begin;
\ir 00_fixtures.inc
select plan(3);

create temp table fx as select pg_temp.mk_branch('basic') br;
alter table fx add column dev uuid;
update fx set dev = pg_temp.mk_device(br);
update public.businesses set category = 'salon' where id = (select business_id from public.branches where id = (select br from fx));

select is(public.s_state(dev) #>> '{branch,category}', 'salon', 'the staff screen knows the activity (for its colour)') from fx;
select ok(jsonb_typeof(public.s_state(dev) -> 'tickets') = 'array', 'tickets are still there') from fx;
select ok(public.s_state(gen_random_uuid()) is not null, 'an unknown device still gets an answer') ;

select * from finish();
