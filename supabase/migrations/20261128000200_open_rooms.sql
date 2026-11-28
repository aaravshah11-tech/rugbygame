-- Live rooms: anyone with the 4-letter code can join (not just the host's friends).
-- The room is still private to the host and that one guest once joined.
create or replace function public.join_live_room(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  r live_rooms;
begin
  if not exists (select 1 from profiles where id = auth.uid()) then raise exception 'make an online name first'; end if;
  select * into r from live_rooms where code = upper(p_code) and created_at > now() - interval '3 hours' for update;
  if not found then raise exception 'room not found'; end if;
  if r.host = auth.uid() then return r.host; end if;
  if r.guest is not null and r.guest <> auth.uid() then raise exception 'room is full'; end if;
  update live_rooms set guest = auth.uid() where code = r.code;
  return r.host;
end $$;
