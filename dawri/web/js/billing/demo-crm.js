// Demo mode copy of the sales follow-up SQL (20261218000100_sales_crm.sql): leads and the pipeline, the client timeline,
// collection and renewal reminders, and per-client offers, on the in-browser demo database.
import { seedBilling } from "./demo-billing.js";

const STAGES = ["new", "contacted", "quote_sent", "trial", "won", "lost"];
export const STAGE_AR = { new: "جديد", contacted: "تواصلنا", quote_sent: "عرض مرسل", trial: "تجربة", won: "مشترك", lost: "خسرناه" };
const KIND_TITLE = { note: "ملاحظة", call: "مكالمة", whatsapp: "رسالة واتساب", meeting: "زيارة أو اجتماع" };

function seedCrm(uid, iso, bizs = []) {
  const day = 864e5, now = Date.now();
  const lead = (name, stage, extra = {}) => ({ id: uid(), name, contact_name: null, phone: null, email: null, category: "barber", city: "الرياض", source: null, stage, plan: "growth",
    expected_value: 399, next_follow_up: null, notes: null, lost_reason: null, business_id: null, stage_changed_at: iso(), created_at: iso(), updated_at: iso(), ...extra });
  const leads = [
    lead("حلاق الفخامة · العليا", "new", { contact_name: "أبو فهد", phone: "0550000101", source: "زيارة ميدانية", next_follow_up: new Date(now + 3 * 3600e3).toISOString().slice(0, 10) }),
    lead("مشغل لمسة ورد", "contacted", { category: "salon", contact_name: "أم سارة", phone: "0550000102", source: "إنستقرام", next_follow_up: new Date(now + 3 * 3600e3 + 2 * day).toISOString().slice(0, 10) }),
    lead("مطعم الندى", "quote_sent", { category: "restaurant", phone: "0550000103", source: "توصية عميل", plan: "basic", expected_value: 199 }),
    lead("مقهى السحابة", "lost", { category: "cafe", source: "معرض", lost_reason: "يبي يجرب بعد رمضان" }),
  ];
  const events = leads.map((l) => ({ id: uid(), business_id: null, lead_id: l.id, kind: "created", title: "عميل محتمل جديد", body: l.source, meta: {}, created_at: iso(now - 3 * day) }));
  events.push({ id: uid(), business_id: null, lead_id: leads[1].id, kind: "call", title: "مكالمة", body: "مهتمة، طلبت تشوف صفحة المحل التجريبية قبل العرض.", meta: {}, created_at: iso(now - day) });
  for (const b of bizs) {
    events.push({ id: uid(), business_id: b.id, lead_id: null, kind: "created", title: "تمت إضافة المحل", body: null, meta: {}, created_at: b.created_at ?? iso(now - 40 * day) });
    if (b.plan_until) events.push({ id: uid(), business_id: b.id, lead_id: null, kind: "status", title: `الاشتراك ساري حتى ${String(b.plan_until).slice(0, 10)}`, body: null, meta: {}, created_at: iso(now - 20 * day) });
  }
  return { leads, events, renewal: { days: 7, template: null, lang: "ar", auto: false } };
}

export function crmApi({ getDb, commit, fail, uid, iso, businesses, branches, status }) {
  // seeded once and saved right away: every demo request reloads the database from storage
  const C = () => { if (!getDb().crm) { getDb().crm = seedCrm(uid, iso, businesses()); commit(null); } return getDb().crm; };
  const B = () => { if (!getDb().billing) { getDb().billing = seedBilling(); commit(null); } return getDb().billing; };
  const today = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
  const dayDiff = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5);
  const phoneOf = (bizId) => branches().find((b) => b.business_id === bizId)?.phone ?? null;
  const log = (business_id, lead_id, kind, title, body = null, meta = {}) => {
    if (!business_id && !lead_id) return;
    C().events.push({ id: uid(), business_id: business_id ?? null, lead_id: lead_id ?? null, kind, title, body, meta, created_at: iso() });
  };
  const setStage = (l, stage, reason) => {
    if (l.stage === stage) return;
    const from = l.stage;
    l.stage = stage; l.stage_changed_at = iso(); l.updated_at = iso();
    l.lost_reason = stage === "lost" ? (reason || l.lost_reason || null) : null;
    log(l.business_id, l.id, "stage", `المرحلة: ${STAGE_AR[stage]}`, stage === "lost" ? l.lost_reason : null, { from, to: stage });
  };
  const timeline = (business_id, lead_id) => {
    const b = businesses().find((x) => x.id === business_id);
    return {
      events: C().events.filter((e) => (business_id && e.business_id === business_id) || (lead_id && e.lead_id === lead_id))
        .sort((x, y) => (x.created_at < y.created_at ? 1 : -1)).slice(0, 200),
      business: b ? { id: b.id, name: b.name, next_discount_pct: b.next_discount_pct ?? 0, next_discount_note: b.next_discount_note ?? null, plan_until: b.plan_until, trial_until: b.trial_until,
        phone: phoneOf(b.id), status: status(b), unpaid: B().invoices.filter((i) => i.business_id === b.id && i.status === "unpaid").reduce((a, i) => a + Number(i.total), 0) } : null,
    };
  };
  const crm = () => {
    const t = today(), r = C().renewal;
    return {
      today: t,
      leads: [...C().leads].sort((a, b) => String(a.next_follow_up ?? "9999").localeCompare(String(b.next_follow_up ?? "9999")) || (a.created_at < b.created_at ? 1 : -1)).map((l) => ({ ...l,
        quotes: B().quotes.filter((q) => q.lead_id === l.id).map((q) => ({ id: q.id, number: q.number, status: q.status, total: q.total })),
        business_name: businesses().find((b) => b.id === l.business_id)?.name ?? null,
        last_event_at: C().events.filter((e) => e.lead_id === l.id).map((e) => e.created_at).sort().at(-1) ?? null })),
      receivables: B().invoices.filter((i) => i.status === "unpaid").map((i) => ({ id: i.id, number: i.number, business_id: i.business_id,
        business_name: businesses().find((b) => b.id === i.business_id)?.name ?? i.buyer?.name, phone: i.buyer?.phone ?? phoneOf(i.business_id), contact: i.buyer?.contact,
        total: i.total, issued_at: i.issued_at, due_date: i.due_date, days_late: Math.max(0, dayDiff(t, i.due_date ?? i.issued_at.slice(0, 10))),
        reminded_at: i.reminded_at ?? null, remind_count: i.remind_count ?? 0 })).sort((a, b) => String(a.due_date).localeCompare(String(b.due_date))),
      renewals: businesses().filter((b) => b.trial_until || b.plan_until).map((b) => {
        const ends = b.trial_until ?? b.plan_until, left = dayDiff(new Date(Date.parse(ends) + 3 * 3600e3).toISOString().slice(0, 10), t);
        return { business_id: b.id, name: b.name, plan: b.plan, status: status(b), kind: b.trial_until ? "trial" : "plan", ends_at: ends, days_left: left, phone: phoneOf(b.id),
          reminded_at: b.renewal_reminded_at ?? null, next_discount_pct: b.next_discount_pct ?? 0 };
      }).filter((x) => x.days_left >= -14 && x.days_left <= Math.max(r.days, 30)).sort((a, b) => (a.ends_at < b.ends_at ? -1 : 1)),
      renewal: { ...r, whatsapp_ready: false },
    };
  };
  const leadOf = (id) => C().leads.find((l) => l.id === id) ?? fail("not_found");
  const cleanPhone = (p) => String(p ?? "").replace(/[^0-9+]/g, "") || null;

  return {
    admin(action, body) {
      switch (action) {
        case "crm": return crm();
        case "timeline": return timeline(body.business_id, body.lead_id);
        case "event_add": {
          const p = body.event ?? {}, kind = p.kind ?? "note", text = String(p.body ?? "").trim();
          if (!KIND_TITLE[kind]) fail("invalid_input", { field: "kind" });
          if (text.length < 2) fail("invalid_input", { field: "body" });
          if (!p.business_id && !p.lead_id) fail("invalid_input", { field: "business_id" });
          log(p.business_id, p.lead_id, kind, KIND_TITLE[kind], text);
          if (p.lead_id) { const l = leadOf(p.lead_id); if (l.stage === "new" && kind !== "note") setStage(l, "contacted"); if ("next_follow_up" in p) l.next_follow_up = p.next_follow_up || null; l.updated_at = iso(); }
          commit(null); return timeline(p.business_id, p.lead_id);
        }
        case "lead_save": {
          const p = body.lead ?? {};
          if (String(p.name ?? "").trim().length < 2) fail("invalid_input", { field: "name" });
          if (p.stage && !STAGES.includes(p.stage)) fail("invalid_input", { field: "stage" });
          const fields = { name: p.name.trim(), contact_name: p.contact_name?.trim() || null, phone: cleanPhone(p.phone), email: p.email?.trim() || null, category: p.category || null,
            city: p.city?.trim() || null, source: p.source?.trim() || null, plan: p.plan || null, expected_value: p.expected_value === "" || p.expected_value == null ? null : Number(p.expected_value),
            next_follow_up: p.next_follow_up || null, notes: p.notes?.trim() || null, updated_at: iso() };
          let l = p.id ? leadOf(p.id) : null;
          if (l) { Object.assign(l, fields); if (p.stage) setStage(l, p.stage, p.lost_reason); }
          else { l = { id: uid(), stage: p.stage || "new", lost_reason: null, business_id: p.business_id || null, stage_changed_at: iso(), created_at: iso(), ...fields }; C().leads.push(l); log(null, l.id, "created", "عميل محتمل جديد", l.source); }
          commit(null); return { lead: l };
        }
        case "lead_stage": {
          if (!STAGES.includes(body.stage)) fail("invalid_input", { field: "stage" });
          const l = leadOf(body.lead_id); setStage(l, body.stage, body.reason); commit(null); return { lead: l };
        }
        case "lead_delete": {
          const i = C().leads.findIndex((l) => l.id === body.lead_id); if (i < 0) fail("not_found");
          const [l] = C().leads.splice(i, 1); C().events = C().events.filter((e) => e.lead_id !== l.id || e.business_id);
          B().quotes.forEach((q) => { if (q.lead_id === l.id) q.lead_id = null; });
          commit(null); return { ok: true };
        }
        case "quote_lead": {
          const q = B().quotes.find((x) => x.id === body.quote_id) ?? fail("not_found"), l = leadOf(body.lead_id);
          q.lead_id = l.id; log(null, l.id, "quote", `رُبط عرض السعر ${q.number}`, null, { quote_id: q.id });
          if (["sent", "viewed"].includes(q.status) && ["new", "contacted"].includes(l.stage)) setStage(l, "quote_sent");
          commit(null); return { ok: true };
        }
        case "remind": {
          const p = body.remind ?? {};
          if (p.invoice_id) {
            const inv = B().invoices.find((i) => i.id === p.invoice_id && i.status === "unpaid") ?? fail("not_editable");
            inv.reminded_at = iso(); inv.remind_count = (inv.remind_count ?? 0) + 1;
            log(inv.business_id, null, "reminder", `تذكير بسداد الفاتورة ${inv.number}`, null, { invoice_id: inv.id });
            commit(null); return { ok: true, reminded_at: inv.reminded_at, remind_count: inv.remind_count };
          }
          const b = businesses().find((x) => x.id === p.business_id) ?? fail("not_found");
          b.renewal_reminded_at = iso(); log(b.id, null, "renewal", "تذكير بالتجديد", null, { ends_at: b.trial_until ?? b.plan_until });
          commit(null); return { ok: true, reminded_at: b.renewal_reminded_at };
        }
        case "grant": {
          const b = businesses().find((x) => x.id === body.business_id) ?? fail("not_found"), g = body.grant ?? {}, note = String(g.note ?? "").trim().slice(0, 120) || null;
          if (g.kind === "free_months") {
            const n = Number(g.months); if (!(n >= 1 && n <= 12)) fail("invalid_input", { field: "months" });
            const add = (s) => { const d = new Date(s); d.setMonth(d.getMonth() + n); return d.toISOString(); };
            if (b.trial_until && Date.parse(b.trial_until) > Date.now()) b.trial_until = add(b.trial_until);
            else b.plan_until = add(new Date(Math.max(Date.parse(b.plan_until ?? 0) || 0, Date.now())).toISOString());
            b.is_active = true;
            log(b.id, null, "grant", `منحة: ${n} ${n === 1 ? "شهر مجاني" : n === 2 ? "شهرين مجانية" : "أشهر مجانية"}`, note, { months: n });
          } else if (g.kind === "discount") {
            const pct = Number(g.pct); if (!(pct >= 0 && pct <= 100)) fail("invalid_input", { field: "pct" });
            b.next_discount_pct = pct; b.next_discount_note = pct > 0 ? note : null;
            log(b.id, null, "grant", pct > 0 ? `خصم ${pct}٪ على الفاتورة القادمة` : "أُلغي الخصم المحفوظ", note, { pct });
          } else fail("invalid_input", { field: "kind" });
          commit("*"); return timeline(b.id, null);
        }
        case "renewal_settings_save": {
          const p = body.settings ?? {}, r = C().renewal;
          if (p.days != null) { const n = Number(p.days); if (!(n >= 1 && n <= 60)) fail("invalid_input"); r.days = n; }
          if ("template" in p) { const t = String(p.template ?? "").trim().toLowerCase(); if (t && !/^[a-z0-9_]{1,60}$/.test(t)) fail("invalid_input", { field: "template" }); r.template = t || null; }
          if (p.lang) r.lang = p.lang;
          if (typeof p.auto === "boolean") r.auto = p.auto;
          if (r.auto && !r.template) { r.auto = false; commit(null); fail("invalid_input", { field: "template" }); }
          commit(null); return crm();
        }
        default: return undefined;
      }
    },
    /** The SQL triggers' share: what billing actions write on the timeline and the pipeline. */
    afterBilling(action, body, res) {
      const q = res?.quote, inv = res?.invoice;
      if (action === "quote_save" && q && !body.quote?.id) log(q.business_id, q.lead_id, "quote", `عرض سعر ${q.number}`, null, { quote_id: q.id, total: q.total });
      if (action === "quote_status" && q && body.status !== "delete") {
        const t = { send: "أُرسل عرض السعر ", cancel: "أُلغي عرض السعر ", reopen: "عرض السعر " }[body.status] ?? "عرض السعر ";
        log(q.business_id, q.lead_id, "quote", t + q.number, null, { quote_id: q.id });
        const l = q.lead_id && C().leads.find((x) => x.id === q.lead_id);
        if (l && body.status === "send" && ["new", "contacted"].includes(l.stage)) setStage(l, "quote_sent");
      }
      if (action === "invoice_create" && inv) {
        log(inv.business_id, null, "invoice", `فاتورة ${inv.number}${inv.status === "paid" ? " (مدفوعة)" : ""}`, null, { invoice_id: inv.id, total: inv.total });
        const b = businesses().find((x) => x.id === inv.business_id);
        if (b && b.next_discount_pct > 0 && Number(inv.discount_pct) >= b.next_discount_pct) {
          b.next_discount_pct = 0; b.next_discount_note = null; log(b.id, null, "grant", `استُخدم الخصم المحفوظ في الفاتورة ${inv.number}`);
        }
      }
      if (action === "invoice_update" && inv) {
        if (body.changes?.action === "pay") log(inv.business_id, null, "payment", `تم سداد الفاتورة ${inv.number}`, null, { invoice_id: inv.id, total: inv.total });
        if (body.changes?.action === "void") log(inv.business_id, null, "invoice", `أُلغيت الفاتورة ${inv.number}`, inv.void_reason, { invoice_id: inv.id });
      }
      if (action === "quote_accepted" && q?.lead_id) { const l = C().leads.find((x) => x.id === q.lead_id); if (l) { l.business_id ??= q.business_id; setStage(l, "won"); } }
    },
  };
}
