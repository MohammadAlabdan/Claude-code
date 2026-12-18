begin;
\ir 00_fixtures.inc
select plan(25);

create temp table fx as select pg_temp.mk_branch('basic') br;
alter table fx add column biz uuid, add column owner uuid, add column adm uuid, add column lead uuid, add column q uuid, add column tok text, add column inv uuid;
update fx set biz = (select business_id from public.branches where id = fx.br);
update fx set owner = (select owner_user_id from public.businesses where id = fx.biz);
insert into auth.users(id, email) values ('d0000000-0000-4000-8000-0000000000e1', 'crm-admin@test.local');
insert into public.admins(user_id) values ('d0000000-0000-4000-8000-0000000000e1');
update fx set adm = 'd0000000-0000-4000-8000-0000000000e1';
update public.businesses set is_demo = false where id = (select biz from fx);
update public.branches set phone = '0551234567' where id = (select br from fx);

-- leads and the pipeline
select is(public.a_lead_save(owner, '{"name":"x"}') ->> 'error', 'forbidden', 'only the admin sees leads') from fx;
select is(public.a_lead_save(adm, '{"name":"ا"}') ->> 'error', 'invalid_input', 'a lead needs a name') from fx;
update fx set lead = (public.a_lead_save(adm, '{"name":"حلاق الريم","phone":"055 000 1111","source":"زيارة","category":"barber"}') -> 'lead' ->> 'id')::uuid;
select is((select stage from public.leads where id = (select lead from fx)), 'new', 'a new lead starts as «جديد»');
select is((select phone from public.leads where id = (select lead from fx)), '0550001111', 'the phone is cleaned');
select ok(public.a_event_add(adm, jsonb_build_object('lead_id', lead, 'kind', 'call', 'body', 'كلمته وطلب عرض', 'next_follow_up', '2030-01-05')) ? 'events', 'a call is logged') from fx;
select is((select stage from public.leads where id = (select lead from fx)), 'contacted', 'a call moves a new lead to «تواصلنا»');
select is((select next_follow_up::text from public.leads where id = (select lead from fx)), '2030-01-05', 'with the next follow-up date');

-- a quote tied to the lead moves it forward, and acceptance wins it
update fx set q = (public.a_quote_save(adm, '{"customer_name":"حلاق الريم","plan":"basic","items":[{"title":"الباقة","qty":1,"unit_price":199}]}') -> 'quote' ->> 'id')::uuid;
update fx set tok = (select token from public.quotes where id = fx.q);
select is(public.a_quote_lead(adm, q, lead) ->> 'ok', 'true', 'the quote is tied to the lead') from fx;
select public.a_quote_status(adm, q, 'send') from fx;
select is((select stage from public.leads where id = (select lead from fx)), 'quote_sent', 'sending the quote: «عرض مرسل»');
select public.quote_accept(tok, 'سالم العتيبي') from fx;
select is((select stage from public.leads where id = (select lead from fx)), 'won', 'accepting it: «مشترك»');
select ok((select count(*) from public.client_events where lead_id = (select lead from fx) and kind = 'stage') >= 3, 'every stage change is on the timeline');
select is(public.a_lead_stage(adm, lead, 'lost', 'السعر') -> 'lead' ->> 'lost_reason', 'السعر', 'a lost lead keeps the reason') from fx;

-- the client timeline fills itself
select public.a_update_business(adm, biz, '{"status":"active","start":"2030-01-01","duration":1,"unit":"month"}') from fx;
select ok(exists (select 1 from public.client_events where business_id = (select biz from fx) and kind = 'status'), 'subscription changes are logged');
select ok((public.a_event_add(adm, jsonb_build_object('business_id', biz, 'kind', 'note', 'body', 'يفضّل التواصل مساءً')) -> 'events' -> 0 ->> 'body') = 'يفضّل التواصل مساءً', 'notes come first in the timeline') from fx;
select is(public.a_event_add(adm, jsonb_build_object('business_id', biz, 'kind', 'stage', 'body', 'xx')) ->> 'error', 'invalid_input', 'the admin cannot type system events') from fx;

-- offers: free months and a saved discount
create temp table t0 as select plan_until from public.businesses where id = (select biz from fx);
select public.a_grant(adm, biz, '{"kind":"free_months","months":2,"note":"عميل مميز"}') from fx;
select is((select plan_until from public.businesses where id = (select biz from fx)), (select plan_until + interval '2 months' from t0), 'two free months extend the end date');
select is(public.a_grant(adm, biz, '{"kind":"free_months","months":20}') ->> 'error', 'invalid_input', 'at most 12 free months at once') from fx;
select is((public.a_grant(adm, biz, '{"kind":"discount","pct":20}') -> 'business' ->> 'next_discount_pct')::numeric, 20.00, 'a discount is saved for the next invoice') from fx;
update fx set inv = (public.a_invoice_create(adm, jsonb_build_object('business_id', biz, 'discount_pct', 20, 'due_date', '2020-01-01',
  'items', '[{"title":"الباقة","qty":1,"unit_price":199}]'::jsonb)) -> 'invoice' ->> 'id')::uuid;
select is((select next_discount_pct from public.businesses where id = (select biz from fx)), 0.00, 'the invoice uses the discount up');

-- collection
select is((select (r ->> 'days_late')::int > 0 from jsonb_array_elements(public.a_crm(adm) -> 'receivables') r where r ->> 'id' = (select inv::text from fx)), true, 'an overdue invoice shows how late it is') from fx;
select is((public.a_remind(adm, jsonb_build_object('invoice_id', inv)) ->> 'remind_count')::int, 1, '«ذكّره» counts the reminders') from fx;
select ok(exists (select 1 from public.client_events where business_id = (select biz from fx) and kind = 'reminder'), 'and logs it');
select public.a_invoice_update(adm, inv, '{"action":"pay"}') from fx;
select ok(exists (select 1 from public.client_events where business_id = (select biz from fx) and kind = 'payment'), 'payment is logged');

-- renewals: automatic only with a template
update public.businesses set plan_until = now() + interval '3 days' where id = (select biz from fx);
select is(public.a_renewal_settings_save(adm, '{"auto":true}') ->> 'error', 'invalid_input', 'automatic reminders need an approved template name') from fx;
select is(public.renewal_due() -> 'items', '[]'::jsonb, 'nothing is sent automatically while WhatsApp or the template is missing');

select * from finish();
rollback;
