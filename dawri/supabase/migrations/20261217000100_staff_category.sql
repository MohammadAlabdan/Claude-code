-- The staff screen takes the shop's colour by its activity (salon mauve, car wash aqua, café coffee; barbers keep the brand teal),
-- so its state now says the business category, as the shop page and the ticket already do.
create or replace function public.s_state(p_device uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with base as (select public.s_state_q(p_device) j),
  withcat as (
    select jsonb_set(base.j, '{branch,category}', to_jsonb((
      select z.category from public.branches b join public.businesses z on z.id = b.business_id
      where b.id = (base.j #>> '{branch,id}')::uuid))) j
    from base where base.j ? 'branch' and base.j -> 'branch' <> 'null'::jsonb
    union all select base.j from base where not (base.j ? 'branch') or base.j -> 'branch' = 'null'::jsonb)
  select jsonb_set(withcat.j, '{tickets}', coalesce((
    select jsonb_agg(x || (select jsonb_build_object(
             'arrived', t.arrived_at is not null,
             'on_way', t.arrived_at is null and t.return_now_sent and t.status = 'waiting',
             'travel_min', t.travel_min,
             'whatsapp', exists (select 1 from public.whatsapp_links l where l.ticket_id = t.id))
           from public.tickets t where t.id = (x ->> 'id')::uuid)
           order by ord)
    from jsonb_array_elements(withcat.j -> 'tickets') with ordinality as e(x, ord)), '[]'::jsonb))
  from withcat
$$;
