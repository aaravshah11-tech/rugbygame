-- Try Line online: paste ALL of this into Supabase > SQL Editor > New query, then click Run
-- =====================================================================
-- Try Line ONLINE: everything the online hub needs, in one file.
-- Paste this whole file into Supabase > SQL Editor > New query > Run.
--
-- Privacy: friends-only. Only usernames, badge colours, stats and game data are stored.
-- No real names, no email in tables, no location, no text chat (emotes are a fixed list).
-- Every table has Row Level Security: you can read your own rows and your friends' rows,
-- and you can only change your own. Anything that touches two players (friends, trades,
-- challenges, results) goes through the functions below, which check the numbers first.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- helpers
create or replace function public.week_key(t timestamptz default now()) returns text
language sql immutable as $$ select to_char(date_trunc('week', t at time zone 'utc'), 'YYYY-MM-DD') $$;

-- ---------------------------------------------------------------- profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  username text not null check (username ~ '^[A-Za-z0-9_ ]{3,16}$'),
  friend_code text not null unique check (friend_code ~ '^[A-Z2-9]{6}$'),
  badge jsonb not null default '{}'::jsonb,
  fav_team text,
  level int not null default 1 check (level between 1 and 999),
  achievements jsonb not null default '[]'::jsonb,
  trophies jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create unique index if not exists profiles_username_lower on public.profiles (lower(username));

create table if not exists public.friendships (
  user_id uuid not null references public.profiles on delete cascade,
  friend_id uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id),
  check (user_id <> friend_id)
);

-- is `other` me or one of my friends?
create or replace function public.is_friend_or_me(other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select other = auth.uid() or exists (select 1 from friendships where user_id = auth.uid() and friend_id = other)
$$;

alter table public.profiles enable row level security;
alter table public.friendships enable row level security;
drop policy if exists "profiles read friends" on public.profiles;
create policy "profiles read friends" on public.profiles for select using (public.is_friend_or_me(id));
drop policy if exists "profiles insert own" on public.profiles;
create policy "profiles insert own" on public.profiles for insert with check (id = auth.uid());
drop policy if exists "profiles update own" on public.profiles;
create policy "profiles update own" on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());
drop policy if exists "friendships read own" on public.friendships;
create policy "friendships read own" on public.friendships for select using (user_id = auth.uid());
drop policy if exists "friendships delete own" on public.friendships;
create policy "friendships delete own" on public.friendships for delete using (user_id = auth.uid() or friend_id = auth.uid());

-- new account: username + badge; the friend code is made here so it is always unique
create or replace function public.create_profile(p_username text, p_badge jsonb) returns public.profiles
language plpgsql security definer set search_path = public as $$
declare
  code text;
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  r public.profiles;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select * into r from profiles where id = auth.uid();
  if found then
    update profiles set username = p_username, badge = coalesce(p_badge, badge) where id = auth.uid() returning * into r;
    return r;
  end if;
  loop
    code := '';
    for i in 1..6 loop code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1); end loop;
    exit when not exists (select 1 from profiles where friend_code = code);
  end loop;
  insert into profiles (id, username, friend_code, badge) values (auth.uid(), p_username, code, coalesce(p_badge, '{}'::jsonb)) returning * into r;
  insert into stats (user_id) values (auth.uid()) on conflict do nothing;
  return r;
end $$;

-- add a friend by their 6-character code (both directions)
create or replace function public.add_friend(p_code text) returns public.profiles
language plpgsql security definer set search_path = public as $$
declare f public.profiles; me public.profiles;
begin
  select * into me from profiles where id = auth.uid();
  if not found then raise exception 'make your profile first'; end if;
  select * into f from profiles where friend_code = upper(trim(p_code));
  if not found then raise exception 'no player with that code'; end if;
  if f.id = auth.uid() then raise exception 'that is your own code'; end if;
  if (select count(*) from friendships where user_id = auth.uid()) >= 50 then raise exception 'friends list is full (50)'; end if;
  insert into friendships (user_id, friend_id) values (auth.uid(), f.id), (f.id, auth.uid()) on conflict do nothing;
  insert into notifications (user_id, kind, body) values (f.id, 'friend', jsonb_build_object('from', me.username));
  return f;
end $$;

-- ---------------------------------------------------------------- notifications + emotes
create table if not exists public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles on delete cascade,
  kind text not null,
  body jsonb not null default '{}'::jsonb,
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user on public.notifications (user_id, created_at desc);
alter table public.notifications enable row level security;
drop policy if exists "notifications own" on public.notifications;
create policy "notifications own" on public.notifications for select using (user_id = auth.uid());
drop policy if exists "notifications mark read" on public.notifications;
create policy "notifications mark read" on public.notifications for update using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "notifications delete" on public.notifications;
create policy "notifications delete" on public.notifications for delete using (user_id = auth.uid());

-- new notifications arrive instantly (Realtime)
do $$ begin
  alter publication supabase_realtime add table public.notifications;
exception when duplicate_object or undefined_object then null; end $$;

-- quick-react emotes only: no free text anywhere
create or replace function public.send_emote(p_to uuid, p_emote text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_emote not in ('👏', '🔥', '😂', '😤') then raise exception 'unknown emote'; end if;
  if not exists (select 1 from friendships where user_id = auth.uid() and friend_id = p_to) then raise exception 'not friends'; end if;
  if (select count(*) from notifications where user_id = p_to and kind = 'emote' and body->>'from_id' = auth.uid()::text and created_at > now() - interval '1 minute') >= 5 then
    raise exception 'slow down';
  end if;
  insert into notifications (user_id, kind, body)
  values (p_to, 'emote', jsonb_build_object('emote', p_emote, 'from_id', auth.uid(), 'from', (select username from profiles where id = auth.uid())));
end $$;

-- ---------------------------------------------------------------- stats + leaderboards
create table if not exists public.stats (
  user_id uuid primary key references public.profiles on delete cascade,
  matches int not null default 0,
  wins int not null default 0,
  tries int not null default 0,
  streak int not null default 0,
  best_streak int not null default 0,
  kick_best int not null default 0,
  ut_rating int not null default 0,
  rivals_div int not null default 10,
  week text not null default public.week_key(),
  week_tries int not null default 0,
  week_wins int not null default 0,
  week_matches int not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.stats enable row level security;
drop policy if exists "stats read friends" on public.stats;
create policy "stats read friends" on public.stats for select using (public.is_friend_or_me(user_id));
-- no insert/update policies: stats only change through submit_* below

-- after every match: sanity checked so scores can't be silly
create or replace function public.submit_match(p_us int, p_them int, p_tries int, p_tackles int, p_minutes int) returns public.stats
language plpgsql security definer set search_path = public as $$
declare s public.stats; won boolean := p_us > p_them; wk text := week_key();
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if p_us not between 0 and 200 or p_them not between 0 and 200 then raise exception 'score out of range'; end if;
  if p_tries not between 0 and 30 or p_tries * 5 > p_us then raise exception 'tries out of range'; end if;
  if p_tackles not between 0 and 150 then raise exception 'tackles out of range'; end if;
  if p_minutes not between 1 and 90 then raise exception 'length out of range'; end if;
  -- a full match can't be submitted more than about once a minute
  if exists (select 1 from stats where user_id = auth.uid() and matches > 0 and updated_at > now() - interval '30 seconds') then raise exception 'too fast'; end if;
  insert into stats (user_id) values (auth.uid()) on conflict do nothing;
  update stats set
    matches = matches + 1,
    wins = wins + case when won then 1 else 0 end,
    tries = tries + p_tries,
    streak = case when won then streak + 1 else 0 end,
    best_streak = greatest(best_streak, case when won then streak + 1 else 0 end),
    week_tries = case when week = wk then week_tries else 0 end + p_tries,
    week_wins = case when week = wk then week_wins else 0 end + case when won then 1 else 0 end,
    week_matches = case when week = wk then week_matches else 0 end + 1,
    week = wk,
    updated_at = now()
  where user_id = auth.uid() returning * into s;
  return s;
end $$;

-- Kicking Challenge best, Ultimate Team rating, Rivals division (each range-checked)
create or replace function public.submit_bests(p_kick int, p_ut_rating int, p_rivals_div int) returns public.stats
language plpgsql security definer set search_path = public as $$
declare s public.stats;
begin
  if coalesce(p_kick, 0) not between 0 and 50 then raise exception 'kick out of range'; end if;
  if coalesce(p_ut_rating, 0) not between 0 and 99 then raise exception 'rating out of range'; end if;
  if coalesce(p_rivals_div, 10) not between 1 and 10 then raise exception 'division out of range'; end if;
  insert into stats (user_id) values (auth.uid()) on conflict do nothing;
  update stats set
    kick_best = greatest(kick_best, coalesce(p_kick, 0)),
    ut_rating = coalesce(p_ut_rating, ut_rating),
    rivals_div = coalesce(p_rivals_div, rivals_div)
  where user_id = auth.uid() returning * into s;
  return s;
end $$;

-- ---------------------------------------------------------------- challenges (beat my score)
create table if not exists public.challenges (
  id uuid primary key default gen_random_uuid(),
  from_id uuid not null references public.profiles on delete cascade,
  to_id uuid references public.profiles on delete cascade,
  kind text not null check (kind in ('kick', 'moment', 'drill', 'sevens')),
  seed int not null,
  config jsonb not null default '{}'::jsonb,
  from_score int not null check (from_score between 0 and 1000),
  to_score int check (to_score between 0 and 1000),
  parent uuid references public.challenges on delete set null,
  created_at timestamptz not null default now(),
  done_at timestamptz
);
alter table public.challenges enable row level security;
drop policy if exists "challenges mine" on public.challenges;
create policy "challenges mine" on public.challenges for select using (from_id = auth.uid() or to_id = auth.uid());

create or replace function public.create_challenge(p_to uuid, p_kind text, p_seed int, p_config jsonb, p_score int, p_parent uuid) returns public.challenges
language plpgsql security definer set search_path = public as $$
declare c public.challenges;
begin
  if p_to is not null and not exists (select 1 from friendships where user_id = auth.uid() and friend_id = p_to) then raise exception 'not friends'; end if;
  if (select count(*) from challenges where from_id = auth.uid() and created_at > now() - interval '1 day') >= 30 then raise exception 'too many challenges today'; end if;
  insert into challenges (from_id, to_id, kind, seed, config, from_score, parent) values (auth.uid(), p_to, p_kind, p_seed, coalesce(p_config, '{}'::jsonb), p_score, p_parent) returning * into c;
  if p_to is not null then
    insert into notifications (user_id, kind, body) values (p_to, 'challenge', jsonb_build_object('id', c.id, 'kind', p_kind, 'from', (select username from profiles where id = auth.uid()), 'score', p_score));
  end if;
  return c;
end $$;

-- open a shared link: anyone signed in can see the challenge they were sent
create or replace function public.get_challenge(p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select to_jsonb(c) || jsonb_build_object('from_name', p.username, 'from_badge', p.badge, 'to_name', (select username from profiles where id = c.to_id))
  from challenges c join profiles p on p.id = c.from_id where c.id = p_id
$$;

create or replace function public.answer_challenge(p_id uuid, p_score int) returns public.challenges
language plpgsql security definer set search_path = public as $$
declare c public.challenges; me text;
begin
  if p_score not between 0 and 1000 then raise exception 'score out of range'; end if;
  select * into c from challenges where id = p_id for update;
  if not found then raise exception 'no such challenge'; end if;
  if c.from_id = auth.uid() then raise exception 'that is your own challenge'; end if;
  if c.to_score is not null then raise exception 'already played'; end if;
  if c.to_id is not null and c.to_id <> auth.uid() then raise exception 'not your challenge'; end if;
  -- opening a link from a friend-of-a-friend makes you friends (so you can see each other's results)
  insert into friendships (user_id, friend_id) values (auth.uid(), c.from_id), (c.from_id, auth.uid()) on conflict do nothing;
  update challenges set to_id = auth.uid(), to_score = p_score, done_at = now() where id = p_id returning * into c;
  select username into me from profiles where id = auth.uid();
  insert into notifications (user_id, kind, body) values (c.from_id, 'challenge_result',
    jsonb_build_object('id', c.id, 'kind', c.kind, 'from', me, 'their', p_score, 'yours', c.from_score, 'beat', p_score > c.from_score));
  return c;
end $$;

-- ---------------------------------------------------------------- weekly friends league
create table if not exists public.league_entries (
  week text not null,
  user_id uuid not null references public.profiles on delete cascade,
  results jsonb not null default '{}'::jsonb, -- fixture index -> {us, them, tries, pts}
  points int not null default 0,
  tries int not null default 0,
  played int not null default 0,
  primary key (week, user_id)
);
create table if not exists public.league_results (
  week text not null,
  user_id uuid not null references public.profiles on delete cascade,
  rank int not null,
  points int not null,
  claimed boolean not null default false,
  primary key (week, user_id)
);
alter table public.league_entries enable row level security;
alter table public.league_results enable row level security;
drop policy if exists "league read friends" on public.league_entries;
create policy "league read friends" on public.league_entries for select using (public.is_friend_or_me(user_id));
drop policy if exists "league results read friends" on public.league_results;
create policy "league results read friends" on public.league_results for select using (public.is_friend_or_me(user_id));

create or replace function public.join_league() returns public.league_entries
language plpgsql security definer set search_path = public as $$
declare e public.league_entries;
begin
  insert into league_entries (week, user_id) values (week_key(), auth.uid()) on conflict do nothing;
  select * into e from league_entries where week = week_key() and user_id = auth.uid();
  return e;
end $$;

-- rugby points: 4 win, 2 draw, +1 for 4+ tries, +1 for losing by 7 or less. One go at each fixture.
create or replace function public.submit_league_result(p_fixture int, p_us int, p_them int, p_tries int) returns public.league_entries
language plpgsql security definer set search_path = public as $$
declare e public.league_entries; pts int;
begin
  if p_fixture not between 0 and 4 then raise exception 'bad fixture'; end if;
  if p_us not between 0 and 200 or p_them not between 0 and 200 or p_tries not between 0 and 30 or p_tries * 5 > p_us then raise exception 'score out of range'; end if;
  select * into e from league_entries where week = week_key() and user_id = auth.uid() for update;
  if not found then raise exception 'join the league first'; end if;
  if e.results ? p_fixture::text then raise exception 'already played'; end if;
  pts := case when p_us > p_them then 4 when p_us = p_them then 2 else 0 end
       + case when p_tries >= 4 then 1 else 0 end
       + case when p_us < p_them and p_them - p_us <= 7 then 1 else 0 end;
  update league_entries set
    results = results || jsonb_build_object(p_fixture::text, jsonb_build_object('us', p_us, 'them', p_them, 'tries', p_tries, 'pts', pts)),
    points = points + pts, tries = tries + p_tries, played = played + 1
  where week = week_key() and user_id = auth.uid() returning * into e;
  return e;
end $$;

-- Close any finished week (called by the app when it opens; safe to call many times).
-- Each player's league is them + their friends who joined; the top 3 get a result row.
create or replace function public.finalize_leagues() returns int
language plpgsql security definer set search_path = public as $$
declare w text; u record; r int; n int := 0;
begin
  for w in select distinct week from league_entries where week < week_key() and week not in (select distinct week from league_results) loop
    for u in select * from league_entries where week = w loop
      select 1 + count(*) into r from league_entries o
        where o.week = w and o.user_id <> u.user_id
          and (o.user_id in (select friend_id from friendships where user_id = u.user_id))
          and (o.points > u.points or (o.points = u.points and o.tries > u.tries));
      insert into league_results (week, user_id, rank, points) values (w, u.user_id, r, u.points) on conflict do nothing;
      insert into notifications (user_id, kind, body) values (u.user_id, 'league', jsonb_build_object('week', w, 'rank', r, 'points', u.points));
      if r = 1 then
        update profiles set trophies = trophies || jsonb_build_array(jsonb_build_object('kind', 'league', 'week', w)) where id = u.user_id;
      end if;
      n := n + 1;
    end loop;
  end loop;
  return n;
end $$;

create or replace function public.claim_league_reward(p_week text) returns public.league_results
language plpgsql security definer set search_path = public as $$
declare r public.league_results;
begin
  update league_results set claimed = true where week = p_week and user_id = auth.uid() and not claimed returning * into r;
  if not found then raise exception 'nothing to claim'; end if;
  return r;
end $$;

-- ---------------------------------------------------------------- friend squads + head to head
create table if not exists public.squads (
  user_id uuid primary key references public.profiles on delete cascade,
  club jsonb not null,
  cards jsonb not null check (jsonb_array_length(cards) <= 23),
  rating int not null check (rating between 0 and 99),
  chem int not null check (chem between 0 and 45),
  updated_at timestamptz not null default now()
);
alter table public.squads enable row level security;
drop policy if exists "squads read friends" on public.squads;
create policy "squads read friends" on public.squads for select using (public.is_friend_or_me(user_id));
drop policy if exists "squads write own" on public.squads;
create policy "squads write own" on public.squads for insert with check (user_id = auth.uid());
drop policy if exists "squads update own" on public.squads;
create policy "squads update own" on public.squads for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create table if not exists public.squad_matches (
  id bigint generated always as identity primary key,
  player_id uuid not null references public.profiles on delete cascade,
  owner_id uuid not null references public.profiles on delete cascade,
  player_score int not null check (player_score between 0 and 200),
  owner_score int not null check (owner_score between 0 and 200),
  created_at timestamptz not null default now()
);
alter table public.squad_matches enable row level security;
drop policy if exists "squad matches mine" on public.squad_matches;
create policy "squad matches mine" on public.squad_matches for select using (player_id = auth.uid() or owner_id = auth.uid());

create or replace function public.record_squad_match(p_owner uuid, p_us int, p_them int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from friendships where user_id = auth.uid() and friend_id = p_owner) then raise exception 'not friends'; end if;
  if p_us not between 0 and 200 or p_them not between 0 and 200 then raise exception 'score out of range'; end if;
  insert into squad_matches (player_id, owner_id, player_score, owner_score) values (auth.uid(), p_owner, p_us, p_them);
  insert into notifications (user_id, kind, body) values (p_owner, 'squad_match',
    jsonb_build_object('from', (select username from profiles where id = auth.uid()), 'their', p_us, 'yours', p_them));
end $$;

-- ---------------------------------------------------------------- trading
-- Cards live on each phone. Offered cards are taken out of the sender's club into the trade
-- (escrow); the server only lets each side collect once, so cards can't be duplicated.
create table if not exists public.trades (
  id uuid primary key default gen_random_uuid(),
  from_id uuid not null references public.profiles on delete cascade,
  to_id uuid not null references public.profiles on delete cascade,
  give jsonb not null default '[]'::jsonb,   -- cards the sender gives (escrowed)
  want jsonb not null default '[]'::jsonb,   -- card base ids the sender wants
  coins int not null default 0 check (coins between 0 and 1000000),
  got jsonb,                                 -- the cards the receiver handed over on accept
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled', 'countered')),
  from_collected boolean not null default false,
  to_collected boolean not null default false,
  parent uuid references public.trades on delete set null,
  created_at timestamptz not null default now(),
  done_at timestamptz
);
alter table public.trades enable row level security;
drop policy if exists "trades mine" on public.trades;
create policy "trades mine" on public.trades for select using (from_id = auth.uid() or to_id = auth.uid());

create or replace function public.valid_cards(c jsonb) returns boolean language sql immutable as $$
  select jsonb_typeof(c) = 'array' and jsonb_array_length(c) <= 10
    and not exists (select 1 from jsonb_array_elements(c) x where jsonb_typeof(x->'base') <> 'string' or coalesce((x->>'untradeable')::boolean, false))
$$;

create or replace function public.create_trade(p_to uuid, p_give jsonb, p_want jsonb, p_coins int, p_parent uuid) returns public.trades
language plpgsql security definer set search_path = public as $$
declare t public.trades;
begin
  if not exists (select 1 from friendships where user_id = auth.uid() and friend_id = p_to) then raise exception 'not friends'; end if;
  if not valid_cards(p_give) then raise exception 'bad or untradeable cards'; end if;
  if jsonb_typeof(p_want) <> 'array' or jsonb_array_length(p_want) > 10 then raise exception 'bad wanted list'; end if;
  if jsonb_array_length(p_give) = 0 and jsonb_array_length(p_want) = 0 and coalesce(p_coins, 0) = 0 then raise exception 'empty trade'; end if;
  if (select count(*) from trades where from_id = auth.uid() and created_at > now() - interval '1 day') >= 10 then raise exception 'max 10 trades a day'; end if;
  if p_parent is not null then
    update trades set status = 'countered', done_at = now() where id = p_parent and to_id = auth.uid() and status = 'pending';
  end if;
  insert into trades (from_id, to_id, give, want, coins, parent) values (auth.uid(), p_to, p_give, p_want, coalesce(p_coins, 0), p_parent) returning * into t;
  insert into notifications (user_id, kind, body) values (p_to, 'trade', jsonb_build_object('id', t.id, 'from', (select username from profiles where id = auth.uid()), 'counter', p_parent is not null));
  return t;
end $$;

-- accept (with the cards you hand over), decline, or the sender cancels
create or replace function public.respond_trade(p_id uuid, p_action text, p_got jsonb) returns public.trades
language plpgsql security definer set search_path = public as $$
declare t public.trades;
begin
  select * into t from trades where id = p_id for update;
  if not found then raise exception 'no such trade'; end if;
  if t.status <> 'pending' then raise exception 'trade already %', t.status; end if;
  if p_action = 'cancel' then
    if t.from_id <> auth.uid() then raise exception 'not your trade'; end if;
    update trades set status = 'cancelled', done_at = now() where id = p_id returning * into t;
  elsif t.to_id <> auth.uid() then
    raise exception 'not your trade';
  elsif p_action = 'decline' then
    update trades set status = 'declined', done_at = now() where id = p_id returning * into t;
  elsif p_action = 'accept' then
    if not valid_cards(coalesce(p_got, '[]'::jsonb)) or jsonb_array_length(coalesce(p_got, '[]'::jsonb)) <> jsonb_array_length(t.want) then raise exception 'hand over exactly the wanted cards'; end if;
    update trades set status = 'accepted', got = coalesce(p_got, '[]'::jsonb), to_collected = true, done_at = now() where id = p_id returning * into t;
  else
    raise exception 'unknown action';
  end if;
  insert into notifications (user_id, kind, body) values (case when p_action = 'cancel' then t.to_id else t.from_id end, 'trade_' || t.status,
    jsonb_build_object('id', t.id, 'from', (select username from profiles where id = auth.uid())));
  return t;
end $$;

-- the sender collects: the received cards if accepted, or their own cards back otherwise. Once only.
create or replace function public.collect_trade(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t public.trades;
begin
  update trades set from_collected = true where id = p_id and from_id = auth.uid() and not from_collected and status <> 'pending' returning * into t;
  if not found then return null; end if;
  if t.status = 'accepted' then return jsonb_build_object('cards', t.got, 'coins', 0); end if;
  return jsonb_build_object('cards', t.give, 'coins', t.coins);
end $$;

-- ---------------------------------------------------------------- events
create table if not exists public.event_scores (
  event_id text not null,
  user_id uuid not null references public.profiles on delete cascade,
  score int not null check (score between 0 and 1000),
  updated_at timestamptz not null default now(),
  primary key (event_id, user_id)
);
alter table public.event_scores enable row level security;
drop policy if exists "event scores read friends" on public.event_scores;
create policy "event scores read friends" on public.event_scores for select using (public.is_friend_or_me(user_id));

create or replace function public.submit_event_score(p_event text, p_score int) returns public.event_scores
language plpgsql security definer set search_path = public as $$
declare e public.event_scores;
begin
  if p_event !~ '^[a-z0-9_-]{3,40}$' then raise exception 'bad event'; end if;
  if p_score not between 0 and 1000 then raise exception 'score out of range'; end if;
  insert into event_scores (event_id, user_id, score) values (p_event, auth.uid(), p_score)
  on conflict (event_id, user_id) do update set score = greatest(event_scores.score, excluded.score), updated_at = now()
  returning * into e;
  return e;
end $$;

-- ---------------------------------------------------------------- cloud save (Settings > Cloud)
create table if not exists public.saves (
  user_id uuid primary key references auth.users on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.saves enable row level security;
drop policy if exists "saves own" on public.saves;
create policy "saves own" on public.saves for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------------------------------------------------------------- live matches (signalling only)
-- Live 1v1 uses Supabase Realtime channels ("live:<room>"); nothing is stored.

-- ---------------------------------------------------------------- grants
-- Supabase grants every table to everyone by default; take that back and grant only what's needed
revoke all on all tables in schema public from anon, authenticated;
grant usage on schema public to anon, authenticated;
grant select on all tables in schema public to authenticated;
grant update (username, badge, fav_team, level, achievements) on public.profiles to authenticated;
grant insert on public.profiles to authenticated;
grant update (read) on public.notifications to authenticated;
grant delete on public.notifications, public.friendships to authenticated;
grant insert, update on public.squads to authenticated;
grant insert, update, delete on public.saves to authenticated;
grant execute on all functions in schema public to authenticated;
revoke execute on all functions in schema public from anon;

-- Live 1v1 (beta). A room is a 4-letter code owned by the host. Only a friend of the host can
-- join it, and only the host and that one guest can use the room's realtime channel
-- (private channel, checked against this table). Rooms expire after 3 hours.

create table if not exists public.live_rooms (
  code text primary key check (code ~ '^[A-Z]{4}$'),
  host uuid not null references public.profiles on delete cascade,
  guest uuid references public.profiles on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.live_rooms enable row level security;
drop policy if exists "live rooms: members read" on public.live_rooms;
create policy "live rooms: members read" on public.live_rooms for select to authenticated using (host = auth.uid() or guest = auth.uid());
grant select on public.live_rooms to authenticated;

create or replace function public.create_live_room() returns text
language plpgsql security definer set search_path = public as $$
declare
  c text;
  letters text := 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  i int;
begin
  if not exists (select 1 from profiles where id = auth.uid()) then raise exception 'no profile'; end if;
  delete from live_rooms where created_at < now() - interval '3 hours' or host = auth.uid();
  for tries in 1..40 loop
    c := '';
    for i in 1..4 loop
      c := c || substr(letters, 1 + floor(random() * length(letters))::int, 1);
    end loop;
    begin
      insert into live_rooms (code, host) values (c, auth.uid());
      return c;
    exception when unique_violation then
      -- taken, try another
    end;
  end loop;
  raise exception 'no free room codes, try again';
end $$;

create or replace function public.join_live_room(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  r live_rooms;
begin
  select * into r from live_rooms where code = upper(p_code) and created_at > now() - interval '3 hours' for update;
  if not found then raise exception 'room not found'; end if;
  if r.host = auth.uid() then return r.host; end if;
  if not exists (select 1 from friendships where user_id = r.host and friend_id = auth.uid()) then raise exception 'you can only join a friend''s room'; end if;
  if r.guest is not null and r.guest <> auth.uid() then raise exception 'room is full'; end if;
  update live_rooms set guest = auth.uid() where code = r.code;
  return r.host;
end $$;

create or replace function public.invite_live(p_to uuid, p_code text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from live_rooms where code = upper(p_code) and host = auth.uid()) then raise exception 'not your room'; end if;
  if not exists (select 1 from friendships where user_id = auth.uid() and friend_id = p_to) then raise exception 'not friends'; end if;
  if (select count(*) from notifications where user_id = p_to and kind = 'live' and body->>'from_id' = auth.uid()::text and created_at > now() - interval '1 minute') >= 3 then
    raise exception 'slow down';
  end if;
  insert into notifications (user_id, kind, body)
  values (p_to, 'live', jsonb_build_object('room', upper(p_code), 'from_id', auth.uid(), 'from', (select username from profiles where id = auth.uid())));
end $$;

grant execute on function public.create_live_room() to authenticated;
grant execute on function public.join_live_room(text) to authenticated;
grant execute on function public.invite_live(uuid, text) to authenticated;

-- realtime: the private channel "live:CODE" is only for that room's host and guest
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'realtime' and table_name = 'messages') then
    execute 'drop policy if exists "live room members read" on realtime.messages';
    execute 'drop policy if exists "live room members write" on realtime.messages';
    execute $p$create policy "live room members read" on realtime.messages for select to authenticated using (
      realtime.topic() like 'live:%' and exists (
        select 1 from public.live_rooms r where r.code = substr(realtime.topic(), 6)
          and (r.host = auth.uid() or r.guest = auth.uid()) and r.created_at > now() - interval '3 hours'))$p$;
    execute $p$create policy "live room members write" on realtime.messages for insert to authenticated with check (
      realtime.topic() like 'live:%' and exists (
        select 1 from public.live_rooms r where r.code = substr(realtime.topic(), 6)
          and (r.host = auth.uid() or r.guest = auth.uid()) and r.created_at > now() - interval '3 hours'))$p$;
  end if;
end $$;
