-- One wait story on the shop page.
-- Before: the crowd label counted people only (≤2 «هادي», ≤6 «حركة خفيفة»), so a shop could read «هادي»
-- while its fastest chair was 20 minutes away. Now the label comes from the same minutes the customer sees:
-- the fastest way in (the quickest chair that isn't away, or else the quickest service).
--   ≤10 min → free (هادي) · ≤30 min → some (حركة خفيفة) · more → busy (زحمة)
-- A level the owner set by hand in the last 30 minutes still wins.

/** Minutes until the quickest turn for someone joining now (rounded like every estimate, never below 5). */
create or replace function public.branch_fastest_wait(p_branch uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select min((c->>'estimate_min')::int)
       from jsonb_array_elements(case
              when public.has_feature(p_branch, 'preferred_provider')
               and exists (select 1 from public.services s where s.branch_id = p_branch and s.is_active and s.mode = 'remote')
              then public.branch_chairs(p_branch) else '[]'::jsonb end) c
      where c->>'status' <> 'away'),
    (select min((public.service_join_estimate(s.id)->>'estimate_min')::int)
       from public.services s where s.branch_id = p_branch and s.is_active and s.mode <> 'dropoff'),
    5)
$$;

create or replace function public.wait_level(p_minutes int) returns text
language sql immutable as $$
  select case when p_minutes <= 10 then 'free' when p_minutes <= 30 then 'some' else 'busy' end
$$;

create or replace function public.branch_busy_level(p_branch uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select manual_level from public.branch_status
      where branch_id = p_branch and manual_level is not null and updated_at > now() - interval '30 minutes'),
    public.wait_level(public.branch_fastest_wait(p_branch)))
$$;

-- The shop page also gets the number itself, so the headline and the label always agree.
create or replace function public.public_branch(p_public_id text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  base jsonb := public.public_branch_base(p_public_id);
  b public.branches := public.branch_by_public_id(p_public_id);
begin
  if base ? 'error' then return base; end if;
  return base || jsonb_build_object(
    'quests', case when public.has_feature(b.id, 'quests') then public.quests_view(b.id) else '[]'::jsonb end,
    'chairs', case when public.has_feature(b.id, 'preferred_provider') then public.branch_chairs(b.id) else '[]'::jsonb end,
    'fastest_min', public.branch_fastest_wait(b.id));
end $$;

revoke execute on function public.branch_fastest_wait(uuid) from public, anon, authenticated;
grant execute on function public.branch_fastest_wait(uuid) to service_role;
grant execute on function public.wait_level(int) to anon, authenticated, service_role;
grant execute on function public.public_branch(text) to anon, authenticated, service_role;
