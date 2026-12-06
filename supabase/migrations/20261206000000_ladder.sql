-- Monthly friends ladder: points this month (Rumble, Blitz, live matches) and last month's final total.
alter table public.stats add column if not exists month text not null default '';
alter table public.stats add column if not exists month_pts int not null default 0;
alter table public.stats add column if not exists last_month text not null default '';
alter table public.stats add column if not exists last_month_pts int not null default 0;

create or replace function public.submit_month(p_month text, p_pts int) returns void
language plpgsql security definer set search_path = public as $$
declare s public.stats;
begin
  if p_month !~ '^\d{4}-\d{2}$' then raise exception 'bad month'; end if;
  if p_pts not between 0 and 100000 then raise exception 'points out of range'; end if;
  insert into stats (user_id) values (auth.uid()) on conflict do nothing;
  select * into s from stats where user_id = auth.uid();
  if s.month <> p_month and s.month <> '' then
    update stats set last_month = s.month, last_month_pts = s.month_pts where user_id = auth.uid();
  end if;
  update stats set month = p_month, month_pts = p_pts where user_id = auth.uid();
end $$;
grant execute on function public.submit_month(text, int) to authenticated;
