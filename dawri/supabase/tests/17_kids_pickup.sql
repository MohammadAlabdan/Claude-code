begin;
\ir 00_fixtures.inc
select plan(40);

create temp table fx as select pg_temp.mk_branch('basic') br;
alter table fx add column owner uuid, add column dev uuid, add column fam uuid, add column tok text, add column mom uuid, add column drv uuid,
  add column k1 uuid, add column k2 uuid, add column other_br uuid, add column other_dev uuid;
update fx set owner = pg_temp.owner_of(br), dev = pg_temp.mk_device(br);

-- only nurseries and kids' academies get families
select is(public.o_family_save(owner, br, '{"label":"x","kids":[{"first_name":"أ"}],"guardians":[{"name":"أم أ","relation":"mother"}]}') ->> 'error',
  'not_pickup', 'a barber cannot add families') from fx;
update public.businesses set category = 'nursery' where id = (select business_id from public.branches where id = (select br from fx));
select ok(public.branch_is_pickup(br), 'a nursery is a pickup branch') from fx;
select throws_ok($$insert into public.businesses(name, slug, category) values ('مدرسة', 't-school-x1', 'school')$$, '23514', null, 'unknown activities stay refused');
select lives_ok($$insert into public.businesses(name, slug, category) values ('أكاديمية', 't-academy-x1', 'kids_sports')$$, 'kids'' sports academies are accepted');
select is(public.a_update_business(null, null, '{}') ->> 'error', 'forbidden', 'admin edits stay admin-only');

-- the owner adds a family: children, the people allowed to pick them up, and a private link
select is(public.o_family_save(owner, br, '{"label":"عائلة العتيبي","kids":[],"guardians":[{"name":"أم سلمان","relation":"mother"}]}') ->> 'error',
  'invalid_input', 'a family needs at least one child') from fx;
select is(public.o_family_save(owner, br, '{"label":"عائلة العتيبي","kids":[{"first_name":"سلمان"}],"guardians":[]}') ->> 'error',
  'invalid_input', 'and at least one person allowed to pick up') from fx;
create temp table saved as select public.o_family_save(owner, br,
  '{"label":"عائلة العتيبي","kids":[{"first_name":"سلمان","group_name":"البراعم"},{"first_name":"نورة","group_name":"الزهور"}],"guardians":[{"name":"أم سلمان","relation":"mother"},{"name":"أحمد","relation":"driver"}]}') r from fx;
update fx set fam = (select (r ->> 'family_id')::uuid from saved), tok = (select r ->> 'token' from saved);
update fx set k1 = (select id from public.kids where family_id = fx.fam and first_name = 'سلمان'),
              k2 = (select id from public.kids where family_id = fx.fam and first_name = 'نورة'),
              mom = (select id from public.kid_guardians where family_id = fx.fam and relation = 'mother'),
              drv = (select id from public.kid_guardians where family_id = fx.fam and relation = 'driver');
select ok(length(tok) >= 20, 'a new family gets its private link') from fx;
select is((select count(*)::int from public.kids where family_id = (select fam from fx)), 2, 'with both children');
select is((select access_token_hash from public.kid_families where id = (select fam from fx)), (select public.sha256_hex(tok) from fx), 'only the hash of the link is stored');

-- the parent's card
select is(public.c_family('not-a-real-token-at-all-000') ->> 'error', 'family_not_found', 'a wrong link shows nothing');
select is(jsonb_array_length(public.c_family(tok) -> 'kids'), 2, 'the link shows the family''s children') from fx;
select ok(public.c_family(tok) ->> 'code' ~ '^[0-9]{4}$', 'and the 4-digit code of the day') from fx;
select is(public.c_family(tok) -> 'kids' -> 0 ->> 'status', 'expected', 'before the morning check-in: expected') from fx;
select is(public.c_family_on_way(tok, mom, 10) ->> 'error', 'nothing_to_pick', 'no one to pick up before the children arrive') from fx;

-- morning: staff mark arrivals, the parent is told
create temp table ci as select public.s_pickup_check_in(dev, k1) r from fx;
select is((select r -> 'notify' -> 0 ->> 'kind' from ci), 'kid_in', 'checking in tells the parent');
select is(public.c_family(tok) -> 'kids' -> 0 ->> 'status', 'in_class', 'the child is in class') from fx;
select ok(public.s_pickup_absent(dev, k2) ->> 'ok' = 'true', 'the sister is marked absent') from fx;
select is(public.kid_status(k2, public.riyadh_today()), 'absent', 'absent') from fx;

-- another branch's device cannot touch these children
update fx set other_br = pg_temp.mk_branch('basic');
update fx set other_dev = pg_temp.mk_device(other_br);
select is(public.s_pickup_check_in(other_dev, k1) ->> 'error', 'kid_not_found', 'another shop''s device cannot see the children') from fx;

-- afternoon: the driver is on the way
select is(public.c_family_on_way(tok, gen_random_uuid(), 10) ->> 'error', 'invalid_input', 'only someone on the family''s list can come') from fx;
select is(public.c_family_on_way(tok, drv, 10) -> 'request' ->> 'guardian_name', 'أحمد · السائق', 'the driver is on the way') from fx;
select is(public.kid_status(k1, public.riyadh_today()), 'coming', 'the gate sees him coming') from fx;
select is((public.s_pickup_ready(dev, fam) -> 'notify' -> 0 ->> 'kind'), 'kid_ready', '«جاهز عند البوابة» tells the parent') from fx;
select is(public.c_family_arrived(tok) -> 'request' ->> 'arrived_at' is not null, true, 'the driver reached the gate') from fx;
select is(public.kid_status(k1, public.riyadh_today()), 'at_gate', 'at the gate') from fx;

-- hand-over: the code of the day, to a person on the list
select is(public.s_pickup_handover(dev, fam, array[k1], drv, '0000') ->> 'error',
  case when public.pickup_code(fam) = '0000' then null else 'wrong_code' end, 'a wrong code is refused') from fx;
select ok(exists (select 1 from public.pickup_log where family_id = (select fam from fx) and kind = 'denied'), 'and the refusal is recorded');
select is(public.s_pickup_handover(dev, fam, array[k2], drv, public.pickup_code(fam)) ->> 'error', 'kid_not_present', 'an absent child cannot be handed over') from fx;
select is(public.s_pickup_handover(other_dev, fam, array[k1], drv, public.pickup_code(fam)) ->> 'error', 'family_not_found', 'nor from another shop') from fx;
create temp table ho as select public.s_pickup_handover(dev, fam, array[k1], drv, public.pickup_code(fam)) r from fx;
select is((select r ->> 'picked_up_by' from ho), 'أحمد · السائق', 'handed over to the driver');
select is((select r -> 'notify' -> 0 ->> 'kind' from ho), 'kid_out', 'the parent is told who took him');
select is(public.kid_status(k1, public.riyadh_today()), 'picked_up', 'picked up') from fx;
select ok((select done_at is not null from public.pickup_requests where family_id = (select fam from fx)), 'the request closes once everyone present has gone');
select is(public.s_pickup_check_in(dev, k1) ->> 'error', 'already_picked_up', 'a child who went home cannot be checked in again') from fx;

-- the record cannot be edited
select throws_ok($$update public.pickup_log set guardian_name = 'غيره' where kind = 'handover'$$, '42501', null, 'the hand-over record is append-only');
select is((select count(*)::int from public.pickup_log where family_id = (select fam from fx) and kind = 'handover'), 1, 'one hand-over on record');
select is(jsonb_array_length(public.o_pickup_log(owner, br) -> 'events') >= 6, true, 'the owner sees the day''s record') from fx;

-- a lost phone: a new link, the old one stops
select ok(public.o_family_link(owner, fam) ->> 'token' <> tok, 'a new link') from fx;
select is(public.c_family(tok) ->> 'error', 'family_not_found', 'the old link stops working') from fx;

select * from finish();
rollback;
