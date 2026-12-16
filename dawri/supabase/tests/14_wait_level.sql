begin;
\ir 00_fixtures.inc
select plan(8);

create temp table fx as select pg_temp.mk_branch('basic') br;
alter table fx add column svc uuid;
update fx set svc = pg_temp.mk_service(br, 'remote', 20);
insert into public.providers(branch_id, display_name) select br, 'كرسي ١' from fx;

select is(public.wait_level(10), 'free', '10 minutes or less reads «هادي»');
select is(public.wait_level(30), 'some', 'up to 30 minutes reads «حركة خفيفة»');
select is(public.wait_level(35), 'busy', 'more than 30 minutes reads «زحمة»');

select is((select public.branch_busy_level(br) from fx), 'free', 'nobody waiting: quiet');
-- two people for one 20-minute chair: only 2 waiting (the old rule said «هادي»), but the fastest turn is ~40 minutes
select public.c_join(pg_temp.pid(br), svc, null, 1, 'ar', 'fp-a'), public.c_join(pg_temp.pid(br), svc, null, 1, 'ar', 'fp-b') from fx;
select is((select public.branch_fastest_wait(br) from fx), 40, 'fastest turn is the quickest chair estimate');
select is((select public.branch_busy_level(br) from fx), 'busy', 'the label follows the minutes, not the head count');
select is((select (public.public_branch(pg_temp.pid(br)) ->> 'fastest_min')::int from fx), 40, 'the shop page gets the same number');

-- the owner's own level still wins for 30 minutes
insert into public.branch_status(branch_id, manual_level, updated_at) select br, 'some', now() from fx
  on conflict (branch_id) do update set manual_level = excluded.manual_level, updated_at = excluded.updated_at;
select is((select public.branch_busy_level(br) from fx), 'some', 'a level set by hand still wins');

select * from finish();
rollback;
