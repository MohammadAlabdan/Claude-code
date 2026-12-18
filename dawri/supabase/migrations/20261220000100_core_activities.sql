-- Core activities only: café, restaurant, barber, salon, nursery, kids' sports academy.
-- Bakery, clinic, lab, car wash, phone repair and «other» are no longer offered. Existing rows move to the closest
-- core activity so nothing breaks: bakery → café; everything else → barber's plain queue (same «remote» mode).
-- The drop-off mode (stages) stays in the engine, unused, so a sector can come back later without new tables.

update public.businesses set category = 'cafe' where category = 'bakery';
update public.businesses set category = 'barber' where category in ('clinic','lab','carwash','phone_repair','other');
update public.leads set category = null where category is not null and category not in ('cafe','restaurant','barber','salon','nursery','kids_sports');

alter table public.businesses alter column category set default 'barber';
alter table public.businesses drop constraint businesses_category_check;
alter table public.businesses add constraint businesses_category_check
  check (category in ('cafe','restaurant','barber','salon','nursery','kids_sports'));

create or replace function public.onboard(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  cat text := coalesce(p ->> 'category', '');
  bname text := trim(coalesce(p ->> 'business_name', ''));
  bid uuid;
  brid uuid;
  slug text;
  svc jsonb;
  n int := 0;
  dev jsonb;
  default_mode text;
begin
  if p_user is null then return public.err('unauthorized'); end if;
  if char_length(bname) not between 2 and 80 then return public.err('invalid_input', '{"field":"business_name"}'); end if;
  if cat not in ('cafe','restaurant','barber','salon','nursery','kids_sports') then
    return public.err('invalid_input', '{"field":"category"}');
  end if;
  if jsonb_typeof(p -> 'services') <> 'array' or jsonb_array_length(p -> 'services') not between 1 and 20 then
    return public.err('invalid_input', '{"field":"services"}');
  end if;
  if (select count(*) from public.businesses where owner_user_id = p_user) >= 5 then
    return public.err('too_many_businesses');
  end if;
  default_mode := case when cat in ('cafe','restaurant') then 'receipt' else 'remote' end;

  slug := 'd-' || lower(substr(encode(extensions.gen_random_bytes(5), 'hex'), 1, 8));
  insert into public.businesses(name, slug, category, plan, trial_until, owner_user_id)
  values (bname, slug, cat, 'basic', now() + interval '14 days', p_user) returning id into bid;

  insert into public.branches(business_id, name, address, phone, hours, settings)
  values (bid, coalesce(nullif(trim(p ->> 'branch_name'), ''), bname),
          nullif(left(trim(coalesce(p ->> 'district', '')), 200), ''),
          nullif(left(regexp_replace(coalesce(p ->> 'phone', ''), '[^0-9+]', '', 'g'), 20), ''),
          coalesce(p -> 'hours', '{}'::jsonb),
          jsonb_build_object('staff_languages', jsonb_build_array(coalesce(p ->> 'staff_language', 'ar'))))
  returning id into brid;

  for svc in select * from jsonb_array_elements(p -> 'services') loop
    if char_length(trim(coalesce(svc ->> 'name', ''))) not between 1 and 60 then
      raise exception 'invalid service name' using errcode = '22023';
    end if;
    insert into public.services(branch_id, name, mode, avg_minutes, sort)
    values (brid, trim(svc ->> 'name'), coalesce(svc ->> 'mode', default_mode),
            greatest(1, least(600, coalesce((svc ->> 'avg_minutes')::int, 15))), n);
    n := n + 1;
  end loop;

  insert into public.business_pages(branch_id) values (brid);
  dev := public.o_create_device(p_user, brid, 'جهاز الكاشير', coalesce(p ->> 'staff_language', 'ar'));
  return jsonb_build_object('ok', true, 'business_id', bid, 'slug', slug, 'branch_id', brid,
                            'public_id', (select public_id from public.branches where id = brid),
                            'trial_until', now() + interval '14 days',
                            'pairing_token', dev ->> 'pairing_token');
exception when invalid_parameter_value or check_violation or invalid_text_representation then
  return public.err('invalid_input', jsonb_build_object('field', 'services'));
end $$;

create or replace function public.a_update_business(p_user uuid, p_business uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  st text := p ->> 'status';
  start_at timestamptz;
  n int;
  unit text := coalesce(p ->> 'unit', 'month');
  end_at timestamptz;
begin
  if not public.is_admin(p_user) then return public.err('forbidden'); end if;
  if not exists (select 1 from public.businesses where id = p_business) then return public.err('not_found'); end if;
  if p ? 'plan' and (p ->> 'plan') not in ('basic','growth','full','seasonal') then return public.err('invalid_input', '{"field":"plan"}'); end if;
  if p ? 'name' and char_length(trim(p ->> 'name')) not between 2 and 80 then return public.err('invalid_input', '{"field":"name"}'); end if;
  if p ? 'category' and (p ->> 'category') not in ('cafe','restaurant','barber','salon','nursery','kids_sports') then
    return public.err('invalid_input', '{"field":"category"}');
  end if;

  update public.businesses set
    name = coalesce(nullif(trim(p ->> 'name'), ''), name),
    category = coalesce(p ->> 'category', category),
    plan = coalesce(p ->> 'plan', plan),
    admin_note = case when p ? 'admin_note' then nullif(left(trim(p ->> 'admin_note'), 500), '') else admin_note end,
    plan_until = case when p ? 'plan_until' then (p ->> 'plan_until')::timestamptz else plan_until end,
    trial_until = case when p ? 'trial_until' then (p ->> 'trial_until')::timestamptz else trial_until end,
    is_active = coalesce((p ->> 'is_active')::boolean, is_active)
  where id = p_business;

  if p ? 'phone' then
    update public.branches set phone = nullif(left(regexp_replace(coalesce(p ->> 'phone', ''), '[^0-9+]', '', 'g'), 20), '')
    where id = (select id from public.branches where business_id = p_business order by created_at limit 1);
  end if;

  if st is not null then
    if st not in ('trial','active','inactive') then return public.err('invalid_input', '{"field":"status"}'); end if;
    if st = 'inactive' then
      update public.businesses set is_active = false where id = p_business;
    else
      start_at := coalesce((p ->> 'start')::date::timestamptz, now());
      n := coalesce((p ->> 'duration')::int, case when st = 'trial' then 14 else 1 end);
      if unit not in ('day','month','year') then return public.err('invalid_input', '{"field":"unit"}'); end if;
      if n < 1 or (unit = 'day' and n > 3650) or (unit = 'month' and n > 120) or (unit = 'year' and n > 10) then
        return public.err('invalid_input', '{"field":"duration"}');
      end if;
      -- the subscription ends at the end of its last day, Riyadh time
      end_at := (public.subscription_end(start_at, n, unit)::date + time '23:59:59') at time zone 'Asia/Riyadh';
      if st = 'trial' then
        update public.businesses set is_active = true, plan_started_at = start_at, trial_until = end_at, plan_until = null where id = p_business;
      else
        update public.businesses set is_active = true, plan_started_at = start_at, plan_until = end_at, trial_until = null where id = p_business;
      end if;
    end if;
  end if;

  return jsonb_build_object('ok', true, 'business', (
    select jsonb_build_object('status', public.business_status(b), 'plan_started_at', b.plan_started_at,
                              'plan_until', b.plan_until, 'trial_until', b.trial_until, 'is_active', b.is_active)
    from public.businesses b where b.id = p_business));
exception when invalid_datetime_format or invalid_text_representation or datetime_field_overflow then
  return public.err('invalid_input', '{"field":"date"}');
end $$;
