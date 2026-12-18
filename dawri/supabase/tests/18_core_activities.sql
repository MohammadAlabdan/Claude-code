begin;
\ir 00_fixtures.inc
select plan(8);

create temp table fx as select pg_temp.mk_branch('basic') br;
alter table fx add column owner uuid;
update fx set owner = pg_temp.owner_of(br);

-- only the six core activities are allowed
select throws_ok($$insert into public.businesses(name, slug, category) values ('مغسلة', 't-wash-x1', 'carwash')$$, '23514', null, 'car washes are no longer an activity');
select throws_ok($$insert into public.businesses(name, slug, category) values ('مخبز', 't-bake-x1', 'bakery')$$, '23514', null, 'bakeries are no longer an activity');
select throws_ok($$insert into public.businesses(name, slug, category) values ('أخرى', 't-other-x1', 'other')$$, '23514', null, '«other» is no longer an activity');
select lives_ok($$insert into public.businesses(name, slug, category) values ('مطعم', 't-rest-x1', 'restaurant')$$, 'restaurants are still an activity');

-- signup offers the same six
select is(public.onboard(owner, '{"business_name":"مختبر النور","category":"lab","services":[{"name":"سحب دم"}]}') ->> 'error',
  'invalid_input', 'signup refuses a removed activity') from fx;
alter table fx add column rest uuid, add column acad uuid;
update fx set rest = (public.onboard(owner, '{"business_name":"مطعم الحي","category":"restaurant","services":[{"name":"الطلبات"}]}') ->> 'branch_id')::uuid;
update fx set acad = (public.onboard(owner, '{"business_name":"أكاديمية النجوم","category":"kids_sports","services":[{"name":"استلام اللاعبين"}]}') ->> 'branch_id')::uuid;
select is((select mode from public.services where branch_id = rest), 'receipt', 'a restaurant still starts in pay-and-wait mode') from fx;
select is((select mode from public.services where branch_id = acad), 'remote', 'a kids'' academy starts in the plain queue') from fx;
select is((select count(*)::int from public.businesses where category not in ('cafe','restaurant','barber','salon','nursery','kids_sports')),
  0, 'no shop is left on a removed activity');

select * from finish();
rollback;
