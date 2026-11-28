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
