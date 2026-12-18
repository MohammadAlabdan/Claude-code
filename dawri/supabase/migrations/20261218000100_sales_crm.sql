-- Sales follow-up for the platform admin:
--   1) a timeline per client (and per lead): notes and calls typed by the admin, plus events logged by triggers
--      (shop added, plan/status changes, quotes, invoices, payments, reminders, discounts, free months);
--   2) collection: unpaid invoices with how late they are, and a «ذكّره» log;
--   3) renewals: subscriptions and trials ending soon; a reminder is a prepared WhatsApp message the admin sends,
--      or, once the admin saves an approved Meta template name, the hourly job sends it (Cloud API only);
--   4) leads and the sales pipeline: new → contacted → quote_sent → trial → won / lost, tied to quotes;
--   5) per-client offers: free months (extends the end date) and a discount kept for the next invoice.

-- ---------- leads ----------
create table public.leads (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  contact_name text check (char_length(contact_name) <= 80),
  phone text check (char_length(phone) <= 20),
  email text check (char_length(email) <= 120),
  category text,
  city text check (char_length(city) <= 60),
  source text check (char_length(source) <= 60),
  stage text not null default 'new' check (stage in ('new','contacted','quote_sent','trial','won','lost')),
  plan text,
  expected_value numeric(10,2) check (expected_value between 0 and 1000000),
  next_follow_up date,
  notes text check (char_length(notes) <= 1000),
  lost_reason text check (char_length(lost_reason) <= 200),
  business_id uuid references public.businesses(id) on delete set null,
  stage_changed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index leads_stage_idx on public.leads(stage, next_follow_up);

alter table public.quotes add column if not exists lead_id uuid references public.leads(id) on delete set null;

-- ---------- timeline ----------
create table public.client_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references public.businesses(id) on delete cascade,
  lead_id uuid references public.leads(id) on delete cascade,
  kind text not null check (kind in ('note','call','whatsapp','meeting','created','status','quote','invoice','payment',
                                     'reminder','renewal','grant','stage')),
  title text not null check (char_length(title) between 1 and 160),
  body text check (char_length(body) <= 2000),
  meta jsonb not null default '{}'::jsonb,
  created_by uuid,
  created_at timestamptz not null default clock_timestamp(),
  check (business_id is not null or lead_id is not null)
);
create index client_events_business_idx on public.client_events(business_id, created_at desc);
create index client_events_lead_idx on public.client_events(lead_id, created_at desc);

create or replace function public.client_log(p_business uuid, p_lead uuid, p_kind text, p_title text, p_body text default null,
                                             p_meta jsonb default '{}'::jsonb, p_by uuid default null) returns void
language sql security definer set search_path = public as $$
  insert into public.client_events(business_id, lead_id, kind, title, body, meta, created_by)
  select p_business, p_lead, p_kind, left(p_title, 160), left(p_body, 2000), coalesce(p_meta, '{}'), p_by
  where p_business is not null or p_lead is not null
$$;

-- ---------- per-client offers ----------
alter table public.businesses add column if not exists next_discount_pct numeric(5,2) not null default 0
  check (next_discount_pct between 0 and 100);
alter table public.businesses add column if not exists next_discount_note text check (char_length(next_discount_note) <= 120);

-- ---------- reminders ----------
alter table public.invoices add column if not exists reminded_at timestamptz;
alter table public.invoices add column if not exists remind_count int not null default 0;
alter table public.businesses add column if not exists renewal_reminded_at timestamptz;

alter table public.billing_settings add column if not exists renewal_days int not null default 7 check (renewal_days between 1 and 60);
alter table public.billing_settings add column if not exists renewal_template text check (renewal_template is null or renewal_template ~ '^[a-z0-9_]{1,60}$');
alter table public.billing_settings add column if not exists renewal_template_lang text not null default 'ar' check (renewal_template_lang ~ '^[a-z]{2}(_[A-Z]{2})?$');
alter table public.billing_settings add column if not exists renewal_auto boolean not null default false;

-- ---------- triggers: the timeline fills itself ----------
create or replace function public.trg_business_events() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if not new.is_demo then perform public.client_log(new.id, null, 'created', 'تمت إضافة المحل'); end if;
    return new;
  end if;
  if new.is_demo then return new; end if;
  if new.plan is distinct from old.plan then
    perform public.client_log(new.id, null, 'status', 'تغيّرت الباقة', coalesce(old.plan, '—') || ' ← ' || coalesce(new.plan, '—'));
  end if;
  if new.is_active is distinct from old.is_active then
    perform public.client_log(new.id, null, 'status', case when new.is_active then 'تم تفعيل المحل' else 'تم إيقاف المحل' end);
  end if;
  if new.plan_until is distinct from old.plan_until and new.plan_until is not null then
    perform public.client_log(new.id, null, 'status', 'الاشتراك ساري حتى ' || to_char(new.plan_until at time zone 'Asia/Riyadh', 'YYYY-MM-DD'));
    new.renewal_reminded_at := null;     -- a new period: its own reminder later
  end if;
  if new.trial_until is distinct from old.trial_until and new.trial_until is not null then
    perform public.client_log(new.id, null, 'status', 'التجربة حتى ' || to_char(new.trial_until at time zone 'Asia/Riyadh', 'YYYY-MM-DD'));
    new.renewal_reminded_at := null;
  end if;
  return new;
end $$;
create trigger businesses_events_ins after insert on public.businesses for each row execute function public.trg_business_events();
create trigger businesses_events_upd before update of plan, is_active, plan_until, trial_until on public.businesses
  for each row execute function public.trg_business_events();

create or replace function public.trg_quote_events() returns trigger language plpgsql security definer set search_path = public as $$
declare v_title text;
begin
  if tg_op = 'INSERT' then
    perform public.client_log(new.business_id, new.lead_id, 'quote', 'عرض سعر ' || new.number, null,
      jsonb_build_object('quote_id', new.id, 'total', new.total));
    return new;
  end if;
  if new.status is distinct from old.status then
    v_title := case new.status when 'sent' then 'أُرسل عرض السعر ' when 'viewed' then 'فتح العميل عرض السعر '
                               when 'accepted' then 'قَبِل العميل عرض السعر ' when 'cancelled' then 'أُلغي عرض السعر '
                               else 'عرض السعر ' end || new.number;
    perform public.client_log(new.business_id, new.lead_id, 'quote', v_title, null, jsonb_build_object('quote_id', new.id, 'total', new.total));
  end if;
  -- the pipeline follows the quote
  if new.lead_id is not null then
    if new.status in ('sent','viewed') then
      update public.leads set stage = 'quote_sent', stage_changed_at = now(), updated_at = now()
       where id = new.lead_id and stage in ('new','contacted');
    elsif new.status = 'accepted' and old.status is distinct from 'accepted' then
      update public.leads set stage = 'won', stage_changed_at = now(), updated_at = now(),
                              business_id = coalesce(business_id, new.business_id)
       where id = new.lead_id and stage <> 'won';
    end if;
  end if;
  if new.business_id is not null and old.business_id is null and new.lead_id is not null then
    update public.leads set business_id = new.business_id where id = new.lead_id and business_id is null;
  end if;
  return new;
end $$;
create trigger quotes_events after insert or update on public.quotes for each row execute function public.trg_quote_events();

create or replace function public.trg_lead_stage() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.stage is distinct from old.stage then
    new.stage_changed_at := now();
    perform public.client_log(new.business_id, new.id, 'stage', 'المرحلة: ' || public.lead_stage_label(new.stage),
      case when new.stage = 'lost' then new.lost_reason end, jsonb_build_object('from', old.stage, 'to', new.stage));
  end if;
  return new;
end $$;

create or replace function public.lead_stage_label(p text) returns text language sql immutable as $$
  select case p when 'new' then 'جديد' when 'contacted' then 'تواصلنا' when 'quote_sent' then 'عرض مرسل'
                when 'trial' then 'تجربة' when 'won' then 'مشترك' when 'lost' then 'خسرناه' else p end
$$;
create trigger leads_stage before update of stage on public.leads for each row execute function public.trg_lead_stage();

create or replace function public.trg_invoice_events() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform public.client_log(new.business_id, null, 'invoice', 'فاتورة ' || new.number || case when new.status = 'paid' then ' (مدفوعة)' else '' end,
      null, jsonb_build_object('invoice_id', new.id, 'total', new.total, 'due_date', new.due_date));
    -- a discount saved for this client is used up by the first invoice that carries it
    if new.business_id is not null and new.discount_pct > 0 then
      update public.businesses set next_discount_pct = 0, next_discount_note = null
       where id = new.business_id and next_discount_pct > 0 and next_discount_pct <= new.discount_pct;
      if found then
        perform public.client_log(new.business_id, null, 'grant', 'استُخدم الخصم المحفوظ في الفاتورة ' || new.number);
      end if;
    end if;
    return new;
  end if;
  if new.status = 'paid' and old.status <> 'paid' then
    perform public.client_log(new.business_id, null, 'payment', 'تم سداد الفاتورة ' || new.number, null,
      jsonb_build_object('invoice_id', new.id, 'total', new.total, 'method', new.pay_method));
  elsif new.status = 'void' and old.status <> 'void' then
    perform public.client_log(new.business_id, null, 'invoice', 'أُلغيت الفاتورة ' || new.number, new.void_reason,
      jsonb_build_object('invoice_id', new.id));
  end if;
  return new;
end $$;
create trigger invoices_events after insert or update of status on public.invoices for each row execute function public.trg_invoice_events();

-- ---------- admin: reads ----------
create or replace function public.business_phone(p_business uuid) returns text language sql stable security definer set search_path = public as $$
  select br.phone from public.branches br where br.business_id = p_business order by br.created_at limit 1
$$;

/** Everything the sales tabs need: leads, overdue and unpaid invoices, renewals coming up, and a few totals. */
create or replace function public.a_crm(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare today date := public.riyadh_today(); st public.billing_settings;
begin
  if not public.is_admin(p_user) then return public.err('forbidden'); end if;
  select * into st from public.billing_settings;
  return jsonb_build_object(
    'today', today,
    'leads', (select coalesce(jsonb_agg(to_jsonb(l) || jsonb_build_object(
                'quotes', (select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'number', q.number, 'status', q.status, 'total', q.total)
                                   order by q.created_at desc), '[]') from public.quotes q where q.lead_id = l.id),
                'business_name', (select name from public.businesses where id = l.business_id),
                'last_event_at', (select max(created_at) from public.client_events e where e.lead_id = l.id))
              order by l.next_follow_up nulls last, l.created_at desc), '[]') from public.leads l),
    'receivables', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'number', i.number, 'business_id', i.business_id,
                      'business_name', coalesce(bz.name, i.buyer->>'name'), 'phone', coalesce(i.buyer->>'phone', public.business_phone(i.business_id)),
                      'contact', i.buyer->>'contact', 'total', i.total, 'issued_at', i.issued_at, 'due_date', i.due_date,
                      'days_late', greatest(today - coalesce(i.due_date, i.issued_at::date), 0),
                      'reminded_at', i.reminded_at, 'remind_count', i.remind_count)
                    order by coalesce(i.due_date, i.issued_at::date)), '[]')
                    from public.invoices i left join public.businesses bz on bz.id = i.business_id where i.status = 'unpaid'),
    'renewals', (select coalesce(jsonb_agg(r order by r->>'ends_at'), '[]') from (
                   select jsonb_build_object('business_id', b.id, 'name', b.name, 'plan', b.plan, 'status', public.business_status(b),
                     'kind', case when b.trial_until is not null then 'trial' else 'plan' end,
                     'ends_at', coalesce(b.trial_until, b.plan_until),
                     'days_left', (coalesce(b.trial_until, b.plan_until) at time zone 'Asia/Riyadh')::date - today,
                     'phone', public.business_phone(b.id), 'reminded_at', b.renewal_reminded_at,
                     'next_discount_pct', b.next_discount_pct) r
                   from public.businesses b
                   where not b.is_demo and coalesce(b.trial_until, b.plan_until) is not null
                     and (coalesce(b.trial_until, b.plan_until) at time zone 'Asia/Riyadh')::date between today - 14 and today + greatest(st.renewal_days, 30)) x),
    'renewal', jsonb_build_object('days', st.renewal_days, 'template', st.renewal_template, 'lang', st.renewal_template_lang,
                                  'auto', st.renewal_auto, 'whatsapp_ready', public.whatsapp_ready()));
end $$;

/** One client's (or lead's) timeline, plus its offer state. */
create or replace function public.a_timeline(p_user uuid, p_business uuid, p_lead uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin(p_user) then return public.err('forbidden'); end if;
  return jsonb_build_object(
    'events', (select coalesce(jsonb_agg(to_jsonb(e) order by e.created_at desc), '[]') from (
                 select * from public.client_events e
                  where (p_business is not null and e.business_id = p_business) or (p_lead is not null and e.lead_id = p_lead)
                  order by e.created_at desc limit 200) e),
    'business', (select jsonb_build_object('id', b.id, 'name', b.name, 'next_discount_pct', b.next_discount_pct,
                   'next_discount_note', b.next_discount_note, 'plan_until', b.plan_until, 'trial_until', b.trial_until,
                   'phone', public.business_phone(b.id), 'status', public.business_status(b),
                   'unpaid', (select coalesce(sum(total), 0) from public.invoices i where i.business_id = b.id and i.status = 'unpaid'))
                 from public.businesses b where b.id = p_business));
end $$;

-- ---------- admin: writes ----------
create or replace function public.a_event_add(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_kind text := coalesce(p->>'kind', 'note'); v_biz uuid := nullif(p->>'business_id', '')::uuid; v_lead uuid := nullif(p->>'lead_id', '')::uuid;
begin
  if not public.is_admin(p_user) then return public.err('forbidden'); end if;
  if v_kind not in ('note','call','whatsapp','meeting') then return public.err('invalid_input', '{"field":"kind"}'); end if;
  if char_length(btrim(coalesce(p->>'body', ''))) not between 2 and 2000 then return public.err('invalid_input', '{"field":"body"}'); end if;
  if v_biz is null and v_lead is null then return public.err('invalid_input', '{"field":"business_id"}'); end if;
  perform public.client_log(v_biz, v_lead, v_kind,
    case v_kind when 'call' then 'مكالمة' when 'whatsapp' then 'رسالة واتساب' when 'meeting' then 'زيارة أو اجتماع' else 'ملاحظة' end,
    btrim(p->>'body'), '{}', p_user);
  if v_lead is not null then
    update public.leads set stage = case when stage = 'new' and v_kind <> 'note' then 'contacted' else stage end,
      next_follow_up = case when p ? 'next_follow_up' then nullif(p->>'next_follow_up', '')::date else next_follow_up end,
      updated_at = now() where id = v_lead;
  end if;
  return public.a_timeline(p_user, v_biz, v_lead);
exception when foreign_key_violation or invalid_datetime_format or invalid_text_representation then
  return public.err('invalid_input');
end $$;

create or replace function public.a_lead_save(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := nullif(p->>'id', '')::uuid; l public.leads;
  s text := nullif(p->>'stage', '');
begin
  if not public.is_admin(p_user) then return public.err('forbidden'); end if;
  if char_length(btrim(coalesce(p->>'name', ''))) < 2 then return public.err('invalid_input', '{"field":"name"}'); end if;
  if s is not null and s not in ('new','contacted','quote_sent','trial','won','lost') then return public.err('invalid_input', '{"field":"stage"}'); end if;
  if v_id is null then
    insert into public.leads(name, contact_name, phone, email, category, city, source, stage, plan, expected_value, next_follow_up, notes, business_id)
    values (btrim(p->>'name'), nullif(btrim(coalesce(p->>'contact_name', '')), ''),
            nullif(regexp_replace(coalesce(p->>'phone', ''), '[^0-9+]', '', 'g'), ''), nullif(btrim(coalesce(p->>'email', '')), ''),
            nullif(p->>'category', ''), nullif(btrim(coalesce(p->>'city', '')), ''), nullif(btrim(coalesce(p->>'source', '')), ''),
            coalesce(s, 'new'), nullif(p->>'plan', ''), nullif(p->>'expected_value', '')::numeric, nullif(p->>'next_follow_up', '')::date,
            nullif(btrim(coalesce(p->>'notes', '')), ''), nullif(p->>'business_id', '')::uuid)
    returning * into l;
    perform public.client_log(null, l.id, 'created', 'عميل محتمل جديد', l.source, '{}', p_user);
  else
    update public.leads set name = btrim(p->>'name'), contact_name = nullif(btrim(coalesce(p->>'contact_name', '')), ''),
      phone = nullif(regexp_replace(coalesce(p->>'phone', ''), '[^0-9+]', '', 'g'), ''), email = nullif(btrim(coalesce(p->>'email', '')), ''),
      category = nullif(p->>'category', ''), city = nullif(btrim(coalesce(p->>'city', '')), ''), source = nullif(btrim(coalesce(p->>'source', '')), ''),
      stage = coalesce(s, stage), plan = nullif(p->>'plan', ''), expected_value = nullif(p->>'expected_value', '')::numeric,
      next_follow_up = nullif(p->>'next_follow_up', '')::date, notes = nullif(btrim(coalesce(p->>'notes', '')), ''),
      lost_reason = case when coalesce(s, stage) = 'lost' then coalesce(nullif(btrim(coalesce(p->>'lost_reason', '')), ''), lost_reason) end,
      business_id = coalesce(nullif(p->>'business_id', '')::uuid, business_id), updated_at = now()
    where id = v_id returning * into l;
    if l.id is null then return public.err('not_found'); end if;
  end if;
  return jsonb_build_object('lead', to_jsonb(l));
exception when check_violation or invalid_datetime_format or invalid_text_representation or foreign_key_violation then
  return public.err('invalid_input');
end $$;

create or replace function public.a_lead_stage(p_user uuid, p_lead uuid, p_stage text, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare l public.leads;
begin
  if not public.is_admin(p_user) then return public.err('forbidden'); end if;
  if p_stage not in ('new','contacted','quote_sent','trial','won','lost') then return public.err('invalid_input', '{"field":"stage"}'); end if;
  update public.leads set lost_reason = case when p_stage = 'lost' then nullif(left(btrim(coalesce(p_reason, '')), 200), '') end,
                          stage = p_stage, updated_at = now()
   where id = p_lead returning * into l;
  if l.id is null then return public.err('not_found'); end if;
  return jsonb_build_object('lead', to_jsonb(l));
end $$;

create or replace function public.a_lead_delete(p_user uuid, p_lead uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin(p_user) then return public.err('forbidden'); end if;
  delete from public.leads where id = p_lead;
  if not found then return public.err('not_found'); end if;
  return jsonb_build_object('ok', true);
end $$;

/** Ties a quote to a lead (the quote editor sends lead_id after saving). */
create or replace function public.a_quote_lead(p_user uuid, p_quote uuid, p_lead uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin(p_user) then return public.err('forbidden'); end if;
  update public.quotes set lead_id = p_lead where id = p_quote;
  if not found then return public.err('not_found'); end if;
  perform public.client_log(null, p_lead, 'quote', 'رُبط عرض السعر ' || (select number from public.quotes where id = p_quote), null,
    jsonb_build_object('quote_id', p_quote));
  if (select status from public.quotes where id = p_quote) in ('sent','viewed') then
    update public.leads set stage = 'quote_sent', updated_at = now() where id = p_lead and stage in ('new','contacted');
  end if;
  return jsonb_build_object('ok', true);
exception when foreign_key_violation then
  return public.err('not_found');
end $$;

/**
 * A reminder the admin sends by hand (a prepared WhatsApp message they open): records it on the timeline.
 * p: {invoice_id} for a payment reminder, or {business_id} for a renewal reminder.
 */
create or replace function public.a_remind(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare inv public.invoices; b public.businesses;
begin
  if not public.is_admin(p_user) then return public.err('forbidden'); end if;
  if p ? 'invoice_id' then
    update public.invoices set reminded_at = now(), remind_count = remind_count + 1
     where id = nullif(p->>'invoice_id', '')::uuid and status = 'unpaid' returning * into inv;
    if inv.id is null then return public.err('not_editable'); end if;
    perform public.client_log(inv.business_id, null, 'reminder', 'تذكير بسداد الفاتورة ' || inv.number, null,
      jsonb_build_object('invoice_id', inv.id, 'channel', coalesce(p->>'channel', 'whatsapp_link')), p_user);
    return jsonb_build_object('ok', true, 'reminded_at', inv.reminded_at, 'remind_count', inv.remind_count);
  end if;
  update public.businesses set renewal_reminded_at = now() where id = nullif(p->>'business_id', '')::uuid returning * into b;
  if b.id is null then return public.err('not_found'); end if;
  perform public.client_log(b.id, null, 'renewal', 'تذكير بالتجديد', null,
    jsonb_build_object('ends_at', coalesce(b.trial_until, b.plan_until), 'channel', coalesce(p->>'channel', 'whatsapp_link')), p_user);
  return jsonb_build_object('ok', true, 'reminded_at', b.renewal_reminded_at);
exception when invalid_text_representation then
  return public.err('invalid_input');
end $$;

/**
 * An offer for one client. p: {kind: 'free_months', months: 1..12, note?} extends the current end date
 * (from today if it already ended); {kind: 'discount', pct: 1..100, note?} is saved for the next invoice; pct 0 clears it.
 */
create or replace function public.a_grant(p_user uuid, p_business uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare b public.businesses; n int; pct numeric; base timestamptz; v_note text := nullif(left(btrim(coalesce(p->>'note', '')), 120), '');
begin
  if not public.is_admin(p_user) then return public.err('forbidden'); end if;
  select * into b from public.businesses where id = p_business for update;
  if b.id is null then return public.err('not_found'); end if;
  if p->>'kind' = 'free_months' then
    n := (p->>'months')::int;
    if n is null or n not between 1 and 12 then return public.err('invalid_input', '{"field":"months"}'); end if;
    if b.trial_until is not null and b.trial_until > now() then
      update public.businesses set trial_until = trial_until + make_interval(months => n), is_active = true where id = p_business;
    else
      base := greatest(coalesce(b.plan_until, now()), now());
      update public.businesses set plan_until = base + make_interval(months => n), is_active = true,
        plan_started_at = coalesce(plan_started_at, now()) where id = p_business;
    end if;
    perform public.client_log(p_business, null, 'grant', 'منحة: ' || n || case when n = 1 then ' شهر مجاني' when n = 2 then ' شهرين مجانية' else ' أشهر مجانية' end,
      v_note, jsonb_build_object('months', n), p_user);
  elsif p->>'kind' = 'discount' then
    pct := (p->>'pct')::numeric;
    if pct is null or pct not between 0 and 100 then return public.err('invalid_input', '{"field":"pct"}'); end if;
    update public.businesses set next_discount_pct = pct, next_discount_note = case when pct > 0 then v_note end where id = p_business;
    perform public.client_log(p_business, null, 'grant',
      case when pct > 0 then 'خصم ' || trim(to_char(pct, 'FM990.##')) || '٪ على الفاتورة القادمة' else 'أُلغي الخصم المحفوظ' end,
      v_note, jsonb_build_object('pct', pct), p_user);
  else
    return public.err('invalid_input', '{"field":"kind"}');
  end if;
  return public.a_timeline(p_user, p_business, null);
exception when invalid_text_representation then
  return public.err('invalid_input');
end $$;

create or replace function public.a_renewal_settings_save(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin(p_user) then return public.err('forbidden'); end if;
  update public.billing_settings set
    renewal_days = coalesce((p->>'days')::int, renewal_days),
    renewal_template = case when p ? 'template' then nullif(lower(btrim(coalesce(p->>'template', ''))), '') else renewal_template end,
    renewal_template_lang = coalesce(nullif(btrim(p->>'lang'), ''), renewal_template_lang),
    renewal_auto = coalesce((p->>'auto')::boolean, renewal_auto),
    updated_at = now();
  if (select renewal_auto and renewal_template is null from public.billing_settings) then
    update public.billing_settings set renewal_auto = false;
    return public.err('invalid_input', '{"field":"template"}');
  end if;
  return public.a_crm(p_user);
exception when check_violation or invalid_text_representation then
  return public.err('invalid_input');
end $$;

-- ---------- hourly job: automatic renewal reminders (only with an approved template) ----------
/** Clients to remind now: auto on, a template saved, WhatsApp ready, ending within renewal_days, a phone, not yet reminded this period. */
create or replace function public.renewal_due() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare st public.billing_settings; today date := public.riyadh_today();
begin
  select * into st from public.billing_settings;
  if not st.renewal_auto or st.renewal_template is null or not public.whatsapp_ready() then
    return jsonb_build_object('template', null, 'items', '[]'::jsonb);
  end if;
  return jsonb_build_object('template', st.renewal_template, 'lang', st.renewal_template_lang, 'items', (
    select coalesce(jsonb_agg(jsonb_build_object('business_id', b.id, 'name', b.name,
      'phone', public.business_phone(b.id),
      'ends_on', to_char(coalesce(b.trial_until, b.plan_until) at time zone 'Asia/Riyadh', 'YYYY-MM-DD'))), '[]')
    from public.businesses b
    where not b.is_demo and b.is_active and b.renewal_reminded_at is null
      and public.business_phone(b.id) is not null
      and (coalesce(b.trial_until, b.plan_until) at time zone 'Asia/Riyadh')::date between today and today + st.renewal_days
    limit 50));
end $$;

create or replace function public.renewal_mark(p_business uuid, p_ok boolean, p_error text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_ok then
    update public.businesses set renewal_reminded_at = now() where id = p_business;
    perform public.client_log(p_business, null, 'renewal', 'أُرسل تذكير التجديد تلقائياً عبر واتساب', null, '{"channel":"template"}');
  else
    -- mark it anyway so a broken number is not retried every hour; the admin sees why and can remind by hand
    update public.businesses set renewal_reminded_at = now() where id = p_business;
    perform public.client_log(p_business, null, 'renewal', 'تعذّر إرسال تذكير التجديد تلقائياً', left(p_error, 300), '{"channel":"template","ok":false}');
  end if;
end $$;

alter table public.leads enable row level security;
alter table public.client_events enable row level security;
revoke all on public.leads, public.client_events from anon, authenticated;
revoke execute on function public.client_log(uuid, uuid, text, text, text, jsonb, uuid), public.a_crm(uuid), public.a_timeline(uuid, uuid, uuid),
  public.a_event_add(uuid, jsonb), public.a_lead_save(uuid, jsonb), public.a_lead_stage(uuid, uuid, text, text), public.a_lead_delete(uuid, uuid),
  public.a_quote_lead(uuid, uuid, uuid), public.a_remind(uuid, jsonb), public.a_grant(uuid, uuid, jsonb), public.a_renewal_settings_save(uuid, jsonb),
  public.renewal_due(), public.renewal_mark(uuid, boolean, text), public.business_phone(uuid) from public, anon, authenticated;
grant execute on function public.client_log(uuid, uuid, text, text, text, jsonb, uuid), public.a_crm(uuid), public.a_timeline(uuid, uuid, uuid),
  public.a_event_add(uuid, jsonb), public.a_lead_save(uuid, jsonb), public.a_lead_stage(uuid, uuid, text, text), public.a_lead_delete(uuid, uuid),
  public.a_quote_lead(uuid, uuid, uuid), public.a_remind(uuid, jsonb), public.a_grant(uuid, uuid, jsonb), public.a_renewal_settings_save(uuid, jsonb),
  public.renewal_due(), public.renewal_mark(uuid, boolean, text), public.business_phone(uuid) to service_role;
grant execute on function public.lead_stage_label(text) to anon, authenticated, service_role;
