-- Online ranks: each player's rank points for the current 4-week season, visible to friends.
alter table public.stats add column if not exists rp int not null default 0;
alter table public.stats add column if not exists season int not null default 0;

create or replace function public.submit_rp(p_rp int, p_season int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_rp not between 0 and 6000 then raise exception 'rank points out of range'; end if;
  if p_season not between 0 and 10000 then raise exception 'bad season'; end if;
  insert into stats (user_id) values (auth.uid()) on conflict do nothing;
  update stats set rp = p_rp, season = p_season where user_id = auth.uid();
end $$;
grant execute on function public.submit_rp(int, int) to authenticated;
