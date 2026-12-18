-- «استلام آمن»: nurseries and kids' sports academies.
-- A family card (a private link for the parent) holds the children and the people allowed to pick them up.
-- Morning: staff mark each child present → the parent is told. Afternoon: the parent says who is coming and when,
-- staff get the child ready, and hand over only against the family's 4-digit code of the day.
-- Every step lands in pickup_log, which nothing in the app can edit.
-- Data kept to the minimum: a child's first name and group only. No photos, no birth dates, no surnames.

-- ---------- activities ----------
alter table public.businesses drop constraint businesses_category_check;
alter table public.businesses add constraint businesses_category_check
  check (category in ('cafe','restaurant','bakery','barber','salon','clinic','lab','carwash','phone_repair','nursery','kids_sports','other'));

create or replace function public.is_pickup_category(p_category text) returns boolean
language sql immutable as $$ select p_category in ('nursery','kids_sports') $$;

create or replace function public.branch_is_pickup(p_branch uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select public.is_pickup_category(z.category) from public.branches b
                   join public.businesses z on z.id = b.business_id where b.id = p_branch), false)
$$;

-- ---------- tables ----------
create table public.kid_families (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id) on delete cascade,
  label text not null check (char_length(label) between 1 and 40),
  access_token_hash text unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index kid_families_branch_idx on public.kid_families(branch_id);

create table public.kids (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id) on delete cascade,
  family_id uuid not null references public.kid_families(id) on delete cascade,
  first_name text not null check (char_length(first_name) between 1 and 30),
  group_name text check (char_length(group_name) <= 30),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create index kids_family_idx on public.kids(family_id);
create index kids_branch_idx on public.kids(branch_id);

create table public.kid_guardians (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.kid_families(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  relation text not null default 'parent'
    check (relation in ('mother','father','parent','driver','grandparent','relative','nanny','other')),
  added_by text not null default 'owner' check (added_by in ('owner','parent')),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create index kid_guardians_family_idx on public.kid_guardians(family_id);

-- one row per child per day once staff touch it
create table public.kid_days (
  kid_id uuid not null references public.kids(id) on delete cascade,
  day date not null,
  branch_id uuid not null references public.branches(id) on delete cascade,
  checked_in_at timestamptz,
  absent boolean not null default false,
  picked_up_at timestamptz,
  picked_up_by text check (char_length(picked_up_by) <= 60),
  picked_up_device uuid references public.staff_devices(id) on delete set null,
  primary key (kid_id, day)
);
create index kid_days_branch_day_idx on public.kid_days(branch_id, day);

-- the parent's "I'm on my way" for today (one per family per day)
create table public.pickup_requests (
  family_id uuid not null references public.kid_families(id) on delete cascade,
  day date not null,
  branch_id uuid not null references public.branches(id) on delete cascade,
  guardian_id uuid references public.kid_guardians(id) on delete set null,
  guardian_name text not null check (char_length(guardian_name) <= 60),
  on_way_at timestamptz not null default now(),
  eta_at timestamptz not null,
  ready_at timestamptz,
  arrived_at timestamptz,
  done_at timestamptz,
  cancelled_at timestamptz,
  primary key (family_id, day)
);
create index pickup_requests_branch_day_idx on public.pickup_requests(branch_id, day);

create table public.pickup_log (
  id bigint generated always as identity primary key,
  branch_id uuid not null references public.branches(id) on delete cascade,
  family_id uuid references public.kid_families(id) on delete set null,
  kid_id uuid references public.kids(id) on delete set null,
  kid_name text check (char_length(kid_name) <= 30),
  day date not null,
  kind text not null check (kind in ('check_in','absent','undo','on_way','cancel','ready','arrived','handover','denied')),
  actor text not null check (actor in ('staff','parent','owner')),
  device_id uuid references public.staff_devices(id) on delete set null,
  device_label text check (char_length(device_label) <= 40),
  guardian_name text check (char_length(guardian_name) <= 60),
  at timestamptz not null default clock_timestamp()
);
create index pickup_log_branch_day_idx on public.pickup_log(branch_id, day, at);

-- the log is a record: rows are added, never changed (only the yearly retention clean-up removes old ones)
create or replace function public.pickup_log_guard() returns trigger
language plpgsql as $$
begin
  if tg_op = 'UPDATE' and (new.branch_id, new.kid_name, new.day, new.kind, new.actor, new.guardian_name, new.at)
       is not distinct from (old.branch_id, old.kid_name, old.day, old.kind, old.actor, old.guardian_name, old.at) then
    return new;   -- set null from a deleted family, child or device keeps the record itself intact
  end if;
  raise exception 'pickup_log is append-only' using errcode = '42501';
end $$;
create trigger pickup_log_no_edit before update on public.pickup_log for each row execute function public.pickup_log_guard();

-- a parent's phone can get the check-in and hand-over notices
alter table public.push_subscriptions add column family_id uuid references public.kid_families(id) on delete cascade;
alter table public.push_subscriptions drop constraint push_subscriptions_check;
alter table public.push_subscriptions add constraint push_subscriptions_check
  check (num_nonnulls(ticket_id, owner_user_id, family_id) = 1);
create index push_subscriptions_family_idx on public.push_subscriptions(family_id);

alter table public.kid_families enable row level security;
alter table public.kids enable row level security;
alter table public.kid_guardians enable row level security;
alter table public.kid_days enable row level security;
alter table public.pickup_requests enable row level security;
alter table public.pickup_log enable row level security;
revoke all on public.kid_families, public.kids, public.kid_guardians, public.kid_days, public.pickup_requests, public.pickup_log
  from anon, authenticated;

-- ---------- helpers ----------
-- The family's code for the day: HMAC of the branch secret, the family and the date, as 4 digits.
-- Nothing is stored; it changes every day and only the family's link shows it.
create or replace function public.pickup_code(p_family uuid, p_day date default null) returns text
language sql stable security definer set search_path = public as $$
  select public.rotating_code_at(b.redemption_secret || ':pickup:' || f.id::text,
                                 (coalesce(p_day, public.riyadh_today()) - date '2000-01-01')::bigint)
  from public.kid_families f join public.branches b on b.id = f.branch_id where f.id = p_family
$$;

create or replace function public.family_by_token(p_token text) returns public.kid_families
language sql stable security definer set search_path = public as $$
  select f.* from public.kid_families f
  join public.branches b on b.id = f.branch_id join public.businesses z on z.id = b.business_id
  where p_token is not null and char_length(p_token) between 20 and 100
    and f.access_token_hash = public.sha256_hex(p_token) and f.is_active and b.is_active and z.is_active
$$;

create or replace function public.relation_ar(p text) returns text
language sql immutable as $$
  select case p when 'mother' then 'الأم' when 'father' then 'الأب' when 'parent' then 'ولي الأمر' when 'driver' then 'السائق'
    when 'grandparent' then 'الجد أو الجدة' when 'relative' then 'قريب' when 'nanny' then 'المربية' else 'آخر' end
$$;

-- where a child is today: expected · in_class · absent · coming · ready · at_gate · picked_up
create or replace function public.kid_status(p_kid uuid, p_day date) returns text
language sql stable security definer set search_path = public as $$
  select case
    when d.picked_up_at is not null then 'picked_up'
    when d.absent then 'absent'
    when d.checked_in_at is null then 'expected'
    when r.family_id is not null and r.done_at is null and r.cancelled_at is null then
      case when r.arrived_at is not null then 'at_gate' when r.ready_at is not null then 'ready' else 'coming' end
    else 'in_class' end
  from public.kids k
  left join public.kid_days d on d.kid_id = k.id and d.day = p_day
  left join public.pickup_requests r on r.family_id = k.family_id and r.day = p_day
  where k.id = p_kid
$$;

create or replace function public.pickup_log_add(p_branch uuid, p_family uuid, p_kid uuid, p_kind text, p_actor text,
                                                 p_device uuid default null, p_guardian text default null)
returns void language sql security definer set search_path = public as $$
  insert into public.pickup_log(branch_id, family_id, kid_id, kid_name, day, kind, actor, device_id, device_label, guardian_name)
  values (p_branch, p_family, p_kid, (select first_name from public.kids where id = p_kid), public.riyadh_today(), p_kind, p_actor,
          p_device, (select label from public.staff_devices where id = p_device), left(p_guardian, 60))
$$;

-- a request is closed once every child of the family who came today has gone home
create or replace function public.pickup_close_if_done(p_family uuid) returns void
language sql security definer set search_path = public as $$
  update public.pickup_requests r set done_at = now()
  where r.family_id = p_family and r.day = public.riyadh_today() and r.done_at is null and r.cancelled_at is null
    and not exists (select 1 from public.kids k join public.kid_days d on d.kid_id = k.id and d.day = r.day
                    where k.family_id = p_family and k.is_active and d.checked_in_at is not null and d.picked_up_at is null and not d.absent)
$$;

create or replace function public.family_view(p_family uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'family', jsonb_build_object('id', f.id, 'label', f.label),
    'branch', jsonb_build_object('name', b.name, 'public_id', b.public_id, 'phone', b.phone, 'category', z.category, 'business_name', z.name),
    'day', public.riyadh_today(),
    'code', public.pickup_code(f.id),
    'kids', (select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'first_name', k.first_name, 'group_name', k.group_name,
               'status', public.kid_status(k.id, public.riyadh_today()),
               'checked_in_at', d.checked_in_at, 'picked_up_at', d.picked_up_at, 'picked_up_by', d.picked_up_by)
               order by k.created_at), '[]'::jsonb)
             from public.kids k left join public.kid_days d on d.kid_id = k.id and d.day = public.riyadh_today()
             where k.family_id = f.id and k.is_active),
    'guardians', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'relation', g.relation,
                    'relation_ar', public.relation_ar(g.relation), 'added_by', g.added_by) order by g.created_at), '[]'::jsonb)
                  from public.kid_guardians g where g.family_id = f.id and g.is_active),
    'request', (select jsonb_build_object('guardian_id', r.guardian_id, 'guardian_name', r.guardian_name, 'on_way_at', r.on_way_at,
                  'eta_at', r.eta_at, 'ready_at', r.ready_at, 'arrived_at', r.arrived_at, 'done_at', r.done_at)
                from public.pickup_requests r where r.family_id = f.id and r.day = public.riyadh_today() and r.cancelled_at is null),
    'log', (select coalesce(jsonb_agg(jsonb_build_object('kind', l.kind, 'kid_name', l.kid_name, 'guardian_name', l.guardian_name, 'at', l.at)
              order by l.at desc), '[]'::jsonb)
            from (select * from public.pickup_log where family_id = f.id and day = public.riyadh_today() and kind <> 'denied'
                  order by at desc limit 20) l),
    'server_time', now())
  from public.kid_families f join public.branches b on b.id = f.branch_id join public.businesses z on z.id = b.business_id
  where f.id = p_family
$$;

-- ---------- parent (family link) ----------
create or replace function public.c_family(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare f public.kid_families := public.family_by_token(p_token);
begin
  if f.id is null then return public.err('family_not_found'); end if;
  return public.family_view(f.id);
end $$;

create or replace function public.c_family_on_way(p_token text, p_guardian uuid, p_minutes int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  f public.kid_families := public.family_by_token(p_token);
  g public.kid_guardians;
begin
  if f.id is null then return public.err('family_not_found'); end if;
  if p_minutes is null or p_minutes not between 0 and 90 then return public.err('invalid_input', '{"field":"minutes"}'); end if;
  select * into g from public.kid_guardians where id = p_guardian and family_id = f.id and is_active;
  if g.id is null then return public.err('invalid_input', '{"field":"guardian"}'); end if;
  if not exists (select 1 from public.kids k join public.kid_days d on d.kid_id = k.id and d.day = public.riyadh_today()
                 where k.family_id = f.id and k.is_active and d.checked_in_at is not null and d.picked_up_at is null and not d.absent) then
    return public.err('nothing_to_pick');
  end if;
  if not public.hit_rate_limit('pickup-way:' || f.id::text, 30) then return public.err('rate_limited'); end if;
  insert into public.pickup_requests(family_id, day, branch_id, guardian_id, guardian_name, on_way_at, eta_at)
  values (f.id, public.riyadh_today(), f.branch_id, g.id, g.name || ' · ' || public.relation_ar(g.relation), now(), now() + make_interval(mins => p_minutes))
  on conflict (family_id, day) do update set guardian_id = excluded.guardian_id, guardian_name = excluded.guardian_name,
    on_way_at = now(), eta_at = excluded.eta_at, arrived_at = null, cancelled_at = null, done_at = null,
    ready_at = case when public.pickup_requests.done_at is null and public.pickup_requests.cancelled_at is null
                    then public.pickup_requests.ready_at end;
  perform public.pickup_log_add(f.branch_id, f.id, null, 'on_way', 'parent', null, g.name || ' · ' || public.relation_ar(g.relation));
  return public.with_effects(public.family_view(f.id), f.branch_id);
end $$;

create or replace function public.c_family_arrived(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare f public.kid_families := public.family_by_token(p_token); r public.pickup_requests;
begin
  if f.id is null then return public.err('family_not_found'); end if;
  select * into r from public.pickup_requests where family_id = f.id and day = public.riyadh_today()
    and done_at is null and cancelled_at is null for update;
  if r.family_id is null then return public.err('no_request'); end if;
  if r.arrived_at is null then
    update public.pickup_requests set arrived_at = now() where family_id = f.id and day = r.day;
    perform public.pickup_log_add(f.branch_id, f.id, null, 'arrived', 'parent', null, r.guardian_name);
  end if;
  return public.with_effects(public.family_view(f.id), f.branch_id);
end $$;

create or replace function public.c_family_cancel(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare f public.kid_families := public.family_by_token(p_token); n int;
begin
  if f.id is null then return public.err('family_not_found'); end if;
  update public.pickup_requests set cancelled_at = now()
  where family_id = f.id and day = public.riyadh_today() and done_at is null and cancelled_at is null;
  get diagnostics n = row_count;
  if n > 0 then perform public.pickup_log_add(f.branch_id, f.id, null, 'cancel', 'parent'); end if;
  return public.with_effects(public.family_view(f.id), f.branch_id);
end $$;

create or replace function public.c_family_guardian_add(p_token text, p_name text, p_relation text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare f public.kid_families := public.family_by_token(p_token); nm text := trim(coalesce(p_name, ''));
begin
  if f.id is null then return public.err('family_not_found'); end if;
  if char_length(nm) not between 2 and 40 then return public.err('invalid_input', '{"field":"name"}'); end if;
  if p_relation not in ('mother','father','parent','driver','grandparent','relative','nanny','other') then
    return public.err('invalid_input', '{"field":"relation"}');
  end if;
  if (select count(*) from public.kid_guardians where family_id = f.id and is_active) >= 6 then return public.err('too_many'); end if;
  insert into public.kid_guardians(family_id, name, relation, added_by) values (f.id, nm, p_relation, 'parent');
  return public.with_effects(public.family_view(f.id), f.branch_id);
end $$;

create or replace function public.c_family_guardian_remove(p_token text, p_guardian uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare f public.kid_families := public.family_by_token(p_token);
begin
  if f.id is null then return public.err('family_not_found'); end if;
  if (select count(*) from public.kid_guardians where family_id = f.id and is_active) <= 1 then return public.err('last_guardian'); end if;
  update public.kid_guardians set is_active = false where id = p_guardian and family_id = f.id;
  return public.with_effects(public.family_view(f.id), f.branch_id);
end $$;

create or replace function public.c_family_subscribe_push(p_token text, p_endpoint text, p_p256dh text, p_auth text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare f public.kid_families := public.family_by_token(p_token);
begin
  if f.id is null then return public.err('family_not_found'); end if;
  if (select count(*) from public.push_subscriptions where family_id = f.id) >= 6 then
    delete from public.push_subscriptions where id = (select id from public.push_subscriptions where family_id = f.id order by created_at limit 1);
  end if;
  insert into public.push_subscriptions(family_id, endpoint, p256dh, auth) values (f.id, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set family_id = excluded.family_id, ticket_id = null, owner_user_id = null,
    p256dh = excluded.p256dh, auth = excluded.auth;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- staff (the gate screen) ----------
create or replace function public.s_pickup_state(p_device uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with d as (select * from public.staff_devices where id = p_device),
  b as (select br.*, z.category, z.name business_name from public.branches br join d on d.branch_id = br.id
        join public.businesses z on z.id = br.business_id),
  today as (select public.riyadh_today() as day)
  select jsonb_build_object(
    'device', (select jsonb_build_object('id', d.id, 'label', d.label, 'language', d.language) from d),
    'branch', (select jsonb_build_object('id', b.id, 'public_id', b.public_id, 'name', b.name, 'category', b.category,
                                         'business_name', b.business_name) from b),
    'day', (select day from today),
    'kids', (select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'family_id', k.family_id, 'first_name', k.first_name,
               'group_name', k.group_name, 'status', public.kid_status(k.id, (select day from today)),
               'checked_in_at', kd.checked_in_at, 'picked_up_at', kd.picked_up_at, 'picked_up_by', kd.picked_up_by)
               order by k.group_name nulls last, k.first_name), '[]'::jsonb)
             from public.kids k join b on b.id = k.branch_id
             join public.kid_families f on f.id = k.family_id and f.is_active
             left join public.kid_days kd on kd.kid_id = k.id and kd.day = (select day from today)
             where k.is_active),
    'families', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'label', f.label,
                   'guardians', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'relation', g.relation,
                                   'relation_ar', public.relation_ar(g.relation), 'added_by', g.added_by) order by g.created_at), '[]'::jsonb)
                                 from public.kid_guardians g where g.family_id = f.id and g.is_active),
                   'request', (select jsonb_build_object('guardian_id', r.guardian_id, 'guardian_name', r.guardian_name,
                                 'on_way_at', r.on_way_at, 'eta_at', r.eta_at, 'ready_at', r.ready_at, 'arrived_at', r.arrived_at)
                               from public.pickup_requests r where r.family_id = f.id and r.day = (select day from today)
                                 and r.done_at is null and r.cancelled_at is null))
                   order by f.label), '[]'::jsonb)
                 from public.kid_families f join b on b.id = f.branch_id where f.is_active),
    'server_time', now())
$$;

create or replace function public.staff_kid(p_device uuid, p_kid uuid) returns public.kids
language sql stable security definer set search_path = public as $$
  select k.* from public.kids k join public.staff_devices d on d.branch_id = k.branch_id
  join public.kid_families f on f.id = k.family_id and f.is_active
  where d.id = p_device and k.id = p_kid and k.is_active
$$;

create or replace function public.s_pickup_check_in(p_device uuid, p_kid uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k public.kids := public.staff_kid(p_device, p_kid); today date := public.riyadh_today(); prev public.kid_days;
begin
  if k.id is null then return public.err('kid_not_found'); end if;
  select * into prev from public.kid_days where kid_id = k.id and day = today for update;
  if prev.picked_up_at is not null then return public.err('already_picked_up'); end if;
  if prev.checked_in_at is not null and not prev.absent then return public.with_effects(jsonb_build_object('ok', true, 'already', true), k.branch_id); end if;
  insert into public.kid_days(kid_id, day, branch_id, checked_in_at, absent) values (k.id, today, k.branch_id, now(), false)
  on conflict (kid_id, day) do update set checked_in_at = now(), absent = false;
  perform public.pickup_log_add(k.branch_id, k.family_id, k.id, 'check_in', 'staff', p_device);
  return public.with_effects(jsonb_build_object('ok', true), k.branch_id,
    jsonb_build_array(jsonb_build_object('family_id', k.family_id, 'kind', 'kid_in', 'name', k.first_name)));
end $$;

create or replace function public.s_pickup_absent(p_device uuid, p_kid uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k public.kids := public.staff_kid(p_device, p_kid); today date := public.riyadh_today();
begin
  if k.id is null then return public.err('kid_not_found'); end if;
  if exists (select 1 from public.kid_days where kid_id = k.id and day = today and picked_up_at is not null) then
    return public.err('already_picked_up');
  end if;
  insert into public.kid_days(kid_id, day, branch_id, absent) values (k.id, today, k.branch_id, true)
  on conflict (kid_id, day) do update set absent = true, checked_in_at = null;
  perform public.pickup_log_add(k.branch_id, k.family_id, k.id, 'absent', 'staff', p_device);
  perform public.pickup_close_if_done(k.family_id);
  return public.with_effects(jsonb_build_object('ok', true), k.branch_id);
end $$;

-- a wrong tap in the morning: back to "expected"
create or replace function public.s_pickup_undo(p_device uuid, p_kid uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k public.kids := public.staff_kid(p_device, p_kid); today date := public.riyadh_today(); n int;
begin
  if k.id is null then return public.err('kid_not_found'); end if;
  delete from public.kid_days where kid_id = k.id and day = today and picked_up_at is null;
  get diagnostics n = row_count;
  if n = 0 then return public.err('invalid_state'); end if;
  perform public.pickup_log_add(k.branch_id, k.family_id, k.id, 'undo', 'staff', p_device);
  return public.with_effects(jsonb_build_object('ok', true), k.branch_id);
end $$;

-- "جاهز عند البوابة": the child is brought to the gate; the parent is told
create or replace function public.s_pickup_ready(p_device uuid, p_family uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  d public.staff_devices;
  r public.pickup_requests;
  names text;
begin
  select * into d from public.staff_devices where id = p_device;
  select * into r from public.pickup_requests where family_id = p_family and branch_id = d.branch_id
    and day = public.riyadh_today() and done_at is null and cancelled_at is null for update;
  if r.family_id is null then return public.err('no_request'); end if;
  update public.pickup_requests set ready_at = coalesce(ready_at, now()) where family_id = r.family_id and day = r.day;
  perform public.pickup_log_add(d.branch_id, p_family, null, 'ready', 'staff', p_device, r.guardian_name);
  select string_agg(k.first_name, ' و' order by k.created_at) into names from public.kids k
  join public.kid_days kd on kd.kid_id = k.id and kd.day = r.day
  where k.family_id = p_family and k.is_active and kd.checked_in_at is not null and kd.picked_up_at is null;
  return public.with_effects(jsonb_build_object('ok', true), d.branch_id,
    jsonb_build_array(jsonb_build_object('family_id', p_family, 'kind', 'kid_ready', 'name', coalesce(names, ''))));
end $$;

-- the hand-over itself: only against the family's code of the day, and to a person on the family's list
create or replace function public.s_pickup_handover(p_device uuid, p_family uuid, p_kids uuid[], p_guardian uuid, p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  d public.staff_devices;
  f public.kid_families;
  g public.kid_guardians;
  today date := public.riyadh_today();
  who text;
  names text;
  n int;
begin
  select * into d from public.staff_devices where id = p_device;
  select * into f from public.kid_families where id = p_family and branch_id = d.branch_id and is_active for update;
  if f.id is null then return public.err('family_not_found'); end if;
  if p_kids is null or cardinality(p_kids) = 0 then return public.err('invalid_input', '{"field":"kids"}'); end if;
  select * into g from public.kid_guardians where id = p_guardian and family_id = f.id and is_active;
  if g.id is null then return public.err('invalid_input', '{"field":"guardian"}'); end if;
  -- five wrong codes for a family in an hour lock the hand-over until the parent is called
  if (select count(*) from public.pickup_log where family_id = f.id and kind = 'denied' and at > now() - interval '1 hour') >= 5 then
    return public.err('code_locked');
  end if;
  if p_code is null or p_code !~ '^[0-9]{4}$' or p_code <> public.pickup_code(f.id, today) then
    perform public.pickup_log_add(f.branch_id, f.id, null, 'denied', 'staff', p_device, g.name || ' · ' || public.relation_ar(g.relation));
    return public.err('wrong_code', jsonb_build_object('tries_left',
      greatest(0, 5 - (select count(*) from public.pickup_log where family_id = f.id and kind = 'denied' and at > now() - interval '1 hour'))));
  end if;
  if exists (select 1 from unnest(p_kids) x(id) where not exists (
               select 1 from public.kids k join public.kid_days kd on kd.kid_id = k.id and kd.day = today
               where k.id = x.id and k.family_id = f.id and k.is_active and kd.checked_in_at is not null and kd.picked_up_at is null)) then
    return public.err('kid_not_present');
  end if;
  who := g.name || ' · ' || public.relation_ar(g.relation);
  update public.kid_days set picked_up_at = now(), picked_up_by = who, picked_up_device = p_device
  where kid_id = any(p_kids) and day = today;
  get diagnostics n = row_count;
  insert into public.pickup_log(branch_id, family_id, kid_id, kid_name, day, kind, actor, device_id, device_label, guardian_name)
  select f.branch_id, f.id, k.id, k.first_name, today, 'handover', 'staff', p_device, d.label, who
  from public.kids k where k.id = any(p_kids);
  perform public.pickup_close_if_done(f.id);
  select string_agg(first_name, ' و' order by created_at) into names from public.kids where id = any(p_kids);
  return public.with_effects(jsonb_build_object('ok', true, 'count', n, 'picked_up_by', who), f.branch_id,
    jsonb_build_array(jsonb_build_object('family_id', f.id, 'kind', 'kid_out', 'name', names, 'by', who)));
end $$;

-- ---------- owner ----------
create or replace function public.o_kids(p_user uuid, p_branch uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare today date := public.riyadh_today();
begin
  if not public.can_manage_branch(p_user, p_branch) then return public.err('forbidden'); end if;
  return jsonb_build_object(
    'day', today,
    'counts', (select jsonb_build_object(
        'total', count(*),
        'present', count(*) filter (where s in ('in_class','coming','ready','at_gate')),
        'expected', count(*) filter (where s = 'expected'),
        'absent', count(*) filter (where s = 'absent'),
        'picked_up', count(*) filter (where s = 'picked_up'),
        'waiting', count(*) filter (where s in ('coming','ready','at_gate')))
      from (select public.kid_status(k.id, today) s from public.kids k join public.kid_families f on f.id = k.family_id and f.is_active
            where k.branch_id = p_branch and k.is_active) x),
    'families', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'label', f.label, 'has_link', f.access_token_hash is not null,
        'kids', (select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'first_name', k.first_name, 'group_name', k.group_name,
                   'status', public.kid_status(k.id, today)) order by k.created_at), '[]'::jsonb)
                 from public.kids k where k.family_id = f.id and k.is_active),
        'guardians', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'relation', g.relation,
                        'relation_ar', public.relation_ar(g.relation), 'added_by', g.added_by) order by g.created_at), '[]'::jsonb)
                      from public.kid_guardians g where g.family_id = f.id and g.is_active),
        'request', (select jsonb_build_object('guardian_name', r.guardian_name, 'eta_at', r.eta_at, 'ready_at', r.ready_at, 'arrived_at', r.arrived_at)
                    from public.pickup_requests r where r.family_id = f.id and r.day = today and r.done_at is null and r.cancelled_at is null))
        order by f.label), '[]'::jsonb)
      from public.kid_families f where f.branch_id = p_branch and f.is_active),
    'groups', (select coalesce(jsonb_agg(distinct k.group_name), '[]'::jsonb) from public.kids k
               where k.branch_id = p_branch and k.is_active and k.group_name is not null));
end $$;

-- create or update a family with its children and pickup people; a new family gets its private link
create or replace function public.o_family_save(p_user uuid, p_branch uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  fid uuid := nullif(p ->> 'id', '')::uuid;
  lbl text := trim(coalesce(p ->> 'label', ''));
  tok text;
  x jsonb;
  keep_kids uuid[] := '{}';
  keep_g uuid[] := '{}';
  xid uuid;
begin
  if not public.can_manage_branch(p_user, p_branch) then return public.err('forbidden'); end if;
  if not public.branch_is_pickup(p_branch) then return public.err('not_pickup'); end if;
  if char_length(lbl) not between 1 and 40 then return public.err('invalid_input', '{"field":"label"}'); end if;
  if jsonb_typeof(p -> 'kids') <> 'array' or jsonb_array_length(p -> 'kids') not between 1 and 8 then
    return public.err('invalid_input', '{"field":"kids"}');
  end if;
  if jsonb_typeof(p -> 'guardians') <> 'array' or jsonb_array_length(p -> 'guardians') not between 1 and 6 then
    return public.err('invalid_input', '{"field":"guardians"}');
  end if;
  if fid is null then
    if (select count(*) from public.kid_families where branch_id = p_branch and is_active) >= 500 then return public.err('too_many'); end if;
    tok := public.new_token();
    insert into public.kid_families(branch_id, label, access_token_hash) values (p_branch, lbl, public.sha256_hex(tok)) returning id into fid;
  else
    update public.kid_families set label = lbl, updated_at = now() where id = fid and branch_id = p_branch and is_active;
    if not found then return public.err('not_found'); end if;
  end if;

  for x in select * from jsonb_array_elements(p -> 'kids') loop
    if char_length(trim(coalesce(x ->> 'first_name', ''))) not between 1 and 30 or char_length(coalesce(x ->> 'group_name', '')) > 30 then
      raise exception 'bad kid' using errcode = '22023';
    end if;
    xid := nullif(x ->> 'id', '')::uuid;
    if xid is not null then
      update public.kids set first_name = trim(x ->> 'first_name'), group_name = nullif(trim(coalesce(x ->> 'group_name', '')), '')
      where id = xid and family_id = fid returning id into xid;
    end if;
    if xid is null then
      insert into public.kids(branch_id, family_id, first_name, group_name)
      values (p_branch, fid, trim(x ->> 'first_name'), nullif(trim(coalesce(x ->> 'group_name', '')), '')) returning id into xid;
    end if;
    keep_kids := keep_kids || xid;
  end loop;
  update public.kids set is_active = false where family_id = fid and not (id = any(keep_kids));

  for x in select * from jsonb_array_elements(p -> 'guardians') loop
    if char_length(trim(coalesce(x ->> 'name', ''))) not between 2 and 40
       or coalesce(x ->> 'relation', 'parent') not in ('mother','father','parent','driver','grandparent','relative','nanny','other') then
      raise exception 'bad guardian' using errcode = '22023';
    end if;
    xid := nullif(x ->> 'id', '')::uuid;
    if xid is not null then
      update public.kid_guardians set name = trim(x ->> 'name'), relation = coalesce(x ->> 'relation', 'parent')
      where id = xid and family_id = fid returning id into xid;
    end if;
    if xid is null then
      insert into public.kid_guardians(family_id, name, relation, added_by)
      values (fid, trim(x ->> 'name'), coalesce(x ->> 'relation', 'parent'), 'owner') returning id into xid;
    end if;
    keep_g := keep_g || xid;
  end loop;
  update public.kid_guardians set is_active = false where family_id = fid and not (id = any(keep_g));

  return public.with_effects(jsonb_build_object('ok', true, 'family_id', fid, 'token', tok), p_branch);
exception when invalid_parameter_value or invalid_text_representation then
  return public.err('invalid_input', '{"field":"kids"}');
end $$;

-- a new private link (the old one stops working), e.g. when a phone is lost
create or replace function public.o_family_link(p_user uuid, p_family uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare f public.kid_families; tok text := public.new_token();
begin
  select * into f from public.kid_families where id = p_family and is_active;
  if f.id is null or not public.can_manage_branch(p_user, f.branch_id) then return public.err('forbidden'); end if;
  update public.kid_families set access_token_hash = public.sha256_hex(tok), updated_at = now() where id = f.id;
  delete from public.push_subscriptions where family_id = f.id;
  return jsonb_build_object('ok', true, 'token', tok);
end $$;

-- a family that left: its link stops and its children leave the lists; the hand-over record stays
create or replace function public.o_family_delete(p_user uuid, p_family uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare f public.kid_families;
begin
  select * into f from public.kid_families where id = p_family and is_active;
  if f.id is null or not public.can_manage_branch(p_user, f.branch_id) then return public.err('forbidden'); end if;
  update public.kid_families set is_active = false, access_token_hash = null, updated_at = now() where id = f.id;
  update public.kids set is_active = false where family_id = f.id;
  update public.kid_guardians set is_active = false where family_id = f.id;
  delete from public.push_subscriptions where family_id = f.id;
  return public.with_effects(jsonb_build_object('ok', true), f.branch_id);
end $$;

create or replace function public.o_pickup_log(p_user uuid, p_branch uuid, p_day date default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_manage_branch(p_user, p_branch) then return public.err('forbidden'); end if;
  return jsonb_build_object('day', coalesce(p_day, public.riyadh_today()), 'events', (select coalesce(jsonb_agg(jsonb_build_object(
      'kind', l.kind, 'actor', l.actor, 'kid_name', l.kid_name, 'guardian_name', l.guardian_name, 'device_label', l.device_label,
      'family', f.label, 'at', l.at) order by l.at desc), '[]'::jsonb)
    from public.pickup_log l left join public.kid_families f on f.id = l.family_id
    where l.branch_id = p_branch and l.day = coalesce(p_day, public.riyadh_today())));
end $$;

-- ---------- retention ----------
-- attendance and the hand-over record are kept for a year; the day's requests for a month
create or replace function public.pickup_purge() returns jsonb
language plpgsql security definer set search_path = public as $$
declare a int; b int; c int;
begin
  delete from public.pickup_log where day < public.riyadh_today() - 365;
  get diagnostics a = row_count;
  delete from public.kid_days where day < public.riyadh_today() - 365;
  get diagnostics b = row_count;
  delete from public.pickup_requests where day < public.riyadh_today() - 30;
  get diagnostics c = row_count;
  return jsonb_build_object('log', a, 'days', b, 'requests', c);
end $$;

-- ---------- sign-up and admin accept the two new activities ----------
create or replace function public.onboard(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  cat text := coalesce(p ->> 'category', 'other');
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
  if cat not in ('cafe','restaurant','bakery','barber','salon','clinic','lab','carwash','phone_repair','nursery','kids_sports','other') then
    return public.err('invalid_input', '{"field":"category"}');
  end if;
  if jsonb_typeof(p -> 'services') <> 'array' or jsonb_array_length(p -> 'services') not between 1 and 20 then
    return public.err('invalid_input', '{"field":"services"}');
  end if;
  if (select count(*) from public.businesses where owner_user_id = p_user) >= 5 then
    return public.err('too_many_businesses');
  end if;
  default_mode := case when cat in ('cafe','restaurant','bakery') then 'receipt'
                       when cat in ('carwash','phone_repair') then 'dropoff' else 'remote' end;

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
  if p ? 'category' and (p ->> 'category') not in ('cafe','restaurant','bakery','barber','salon','clinic','lab','carwash','phone_repair','nursery','kids_sports','other') then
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

revoke execute on function public.branch_is_pickup(uuid), public.pickup_code(uuid, date), public.family_by_token(text), public.kid_status(uuid, date),
  public.pickup_log_add(uuid, uuid, uuid, text, text, uuid, text), public.pickup_close_if_done(uuid), public.family_view(uuid),
  public.c_family(text), public.c_family_on_way(text, uuid, int), public.c_family_arrived(text), public.c_family_cancel(text),
  public.c_family_guardian_add(text, text, text), public.c_family_guardian_remove(text, uuid), public.c_family_subscribe_push(text, text, text, text),
  public.s_pickup_state(uuid), public.staff_kid(uuid, uuid), public.s_pickup_check_in(uuid, uuid), public.s_pickup_absent(uuid, uuid),
  public.s_pickup_undo(uuid, uuid), public.s_pickup_ready(uuid, uuid), public.s_pickup_handover(uuid, uuid, uuid[], uuid, text),
  public.o_kids(uuid, uuid), public.o_family_save(uuid, uuid, jsonb), public.o_family_link(uuid, uuid), public.o_family_delete(uuid, uuid),
  public.o_pickup_log(uuid, uuid, date), public.pickup_purge() from public, anon, authenticated;
grant execute on function public.branch_is_pickup(uuid), public.pickup_code(uuid, date), public.family_by_token(text), public.kid_status(uuid, date),
  public.pickup_log_add(uuid, uuid, uuid, text, text, uuid, text), public.pickup_close_if_done(uuid), public.family_view(uuid),
  public.c_family(text), public.c_family_on_way(text, uuid, int), public.c_family_arrived(text), public.c_family_cancel(text),
  public.c_family_guardian_add(text, text, text), public.c_family_guardian_remove(text, uuid), public.c_family_subscribe_push(text, text, text, text),
  public.s_pickup_state(uuid), public.staff_kid(uuid, uuid), public.s_pickup_check_in(uuid, uuid), public.s_pickup_absent(uuid, uuid),
  public.s_pickup_undo(uuid, uuid), public.s_pickup_ready(uuid, uuid), public.s_pickup_handover(uuid, uuid, uuid[], uuid, text),
  public.o_kids(uuid, uuid), public.o_family_save(uuid, uuid, jsonb), public.o_family_link(uuid, uuid), public.o_family_delete(uuid, uuid),
  public.o_pickup_log(uuid, uuid, date), public.pickup_purge() to service_role;
grant execute on function public.is_pickup_category(text), public.relation_ar(text) to anon, authenticated, service_role;
