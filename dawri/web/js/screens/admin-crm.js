// «المتابعة» in the platform dashboard: the sales pipeline (leads), collection (unpaid and late invoices),
// renewals coming up, a timeline per client, and per-client offers (free months, a discount for the next invoice).
// WhatsApp: a prepared message the admin sends with one tap (wa.me, Meta's own link), or, once the admin saves an
// approved Meta template, the hourly job sends renewal reminders by the Cloud API.
import { h, icon, fill, store } from "../ui/dom.js";
import { num, errorText } from "../i18n.js";
import { openSheet } from "../ui/sheet.js";
import { toast } from "../ui/toast.js";

/** «جديد» marks stay on the new parts of the dashboard until this date. */
export const NEW_UNTIL = "2027-01-31";
export const isNew = () => new Date().toISOString().slice(0, 10) <= NEW_UNTIL;
export const newBadge = (title = "إضافة جديدة") => (isNew() ? h("span.badge-new", { title, "data-new": "" }, "جديد") : null);

export const STAGES = [["new", "جديد", "sparkles"], ["contacted", "تواصلنا", "phone-call"], ["quote_sent", "عرض مرسل", "file-dollar"],
  ["trial", "تجربة", "hourglass"], ["won", "مشترك", "trophy"], ["lost", "خسرناه", "mood-sad"]];
const STAGE_AR = Object.fromEntries(STAGES.map(([k, l]) => [k, l]));
const CATS = { barber: "حلاق", salon: "مشغل نسائي", cafe: "مقهى", restaurant: "مطعم", bakery: "مخبز", clinic: "عيادة", lab: "مختبر",
  carwash: "مغسلة سيارات", phone_repair: "صيانة جوالات", nursery: "حضانة وروضة", kids_sports: "أكاديمية رياضة أطفال", other: "أخرى" };
const KIND = { note: ["ملاحظة", "note"], call: ["مكالمة", "phone-call"], whatsapp: ["واتساب", "brand-whatsapp"], meeting: ["زيارة", "map-pin"],
  created: ["إضافة", "user-plus"], status: ["الاشتراك", "calendar-check"], quote: ["عرض سعر", "file-dollar"], invoice: ["فاتورة", "receipt"],
  payment: ["دفع", "cash"], reminder: ["تذكير سداد", "bell-ringing"], renewal: ["تذكير تجديد", "refresh"], grant: ["عرض خاص", "gift"], stage: ["مرحلة", "arrow-big-left"] };
const sar = (n) => `${num(Math.round(Number(n ?? 0)).toLocaleString("en-US"))} ر.س`;
const dt = (s) => (s ? new Date(s).toLocaleDateString("ar-SA-u-ca-gregory-nu-arab", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Riyadh" }) : "—");
const dtt = (s) => new Date(s).toLocaleString("ar-SA-u-ca-gregory-nu-arab", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Riyadh" });
const todayRiyadh = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
const field = (label, input, hint) => h("label.field", h("span", label), input, hint ? h("small.muted", hint) : null);
const origin = () => new URL(".", document.baseURI).href.replace(/\/$/, "");

/** Saudi numbers → wa.me id (9665xxxxxxxx). */
export function waNumber(phone) {
  let d = String(phone ?? "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (/^05\d{8}$/.test(d)) d = "966" + d.slice(1);
  else if (/^5\d{8}$/.test(d)) d = "966" + d;
  return /^[1-9]\d{9,14}$/.test(d) ? d : null;
}
export const waLink = (phone, text) => `https://wa.me/${waNumber(phone) ?? ""}?text=${encodeURIComponent(text)}`;

const debtText = (r) => `السلام عليكم${r.contact && !/@/.test(r.contact) ? ` ${r.contact}` : ""}،\nتذكير ودّي من «جاي» بالفاتورة رقم ${r.number} بمبلغ ${sar(r.total)}${r.due_date ? `، وكان موعد سدادها ${dt(r.due_date)}` : ""}.\nتقدر تشوف الفاتورة وبيانات التحويل من لوحة محلك:\n${origin()}/owner\nإذا حوّلت، أرسل لنا صورة الحوالة ونسجّلها لك. شكراً لك 🌿`;
const renewText = (r) => r.kind === "trial"
  ? `السلام عليكم،\nتجربة «${r.name}» في «جاي» ${r.days_left > 0 ? `تنتهي ${dt(r.ends_at)}` : "انتهت"}.\nإذا عجبتك التجربة نجهّز لك الاشتراك عشان ما يوقف الطابور عند زبائنك.${r.next_discount_pct > 0 ? `\nولك خصم ${num(r.next_discount_pct)}٪ على أول فاتورة 🎁` : ""}\nتبي نرسل لك عرض السعر؟`
  : `السلام عليكم،\nاشتراك «${r.name}» في «جاي» ${r.days_left > 0 ? `ينتهي ${dt(r.ends_at)}` : "انتهى"}.\nتبي نجدد لك بنفس الباقة؟${r.next_discount_pct > 0 ? `\nولك خصم ${num(r.next_discount_pct)}٪ على التجديد 🎁` : ""}\nنرسل لك الفاتورة وبيانات التحويل، ويستمر كل شي بدون توقف.`;

// ===================== timeline (used in the client sheet and the lead sheet) =====================
export function timelineBox({ api, businessId = null, leadId = null, onChange }) {
  const list = h("div.tl", { "data-testid": "timeline" }, h("p.muted.small", "جارٍ التحميل…"));
  let kind = "note";
  const text = h("textarea", { rows: 2, maxlength: 2000, placeholder: "مثال: كلمته وطلب يجرب أسبوع إضافي", "data-testid": "tl-text" });
  const follow = leadId ? h("input", { type: "date", "aria-label": "موعد المتابعة القادم", "data-testid": "tl-follow" }) : null;
  const kinds = h("div.chips.tl-kinds", ["note", "call", "whatsapp", "meeting"].map((k) => h("button.chip", { type: "button", "aria-pressed": String(k === kind), "data-kind": k,
    onclick: (e) => { kind = k; kinds.querySelectorAll(".chip").forEach((c) => c.setAttribute("aria-pressed", String(c === e.currentTarget))); } }, icon(KIND[k][1]), KIND[k][0])));
  const paint = (r) => {
    if (!r.events.length) { fill(list, h("p.muted.small", "ما فيه شي مسجّل بعد. أول ملاحظة أو مكالمة تبدأ السجل.")); return; }
    fill(list, ...r.events.map((e) => h(`div.tl-item.k-${e.kind}`, h("span.tl-dot", icon(KIND[e.kind]?.[1] ?? "point")),
      h("div.tl-body", h("div.tl-head", h("b", e.title), h("time.muted.small", dtt(e.created_at))), e.body ? h("p", e.body) : null))));
  };
  const load = async () => { try { const r = await api.admin("timeline", { business_id: businessId ?? undefined, lead_id: leadId ?? undefined }); paint(r); return r; } catch (x) { fill(list, h("p.err", errorText(x))); } };
  const add = async (e) => {
    const b = e.currentTarget; if (text.value.trim().length < 2) { toast("اكتب ما حصل", { error: true }); return; }
    b.disabled = true;
    try {
      const r = await api.admin("event_add", { event: { business_id: businessId ?? undefined, lead_id: leadId ?? undefined, kind, body: text.value.trim(),
        ...(follow && follow.value ? { next_follow_up: follow.value } : {}) } });
      text.value = ""; if (follow) follow.value = ""; paint(r); toast("سُجّل"); onChange?.();
    } catch (x) { toast(errorText(x), { error: true }); } finally { b.disabled = false; }
  };
  load();
  return { el: h("section.tl-box", h("h3.tl-title", icon("timeline"), "سجل التواصل والعمليات", newBadge()),
    h("div.tl-add", kinds, text, h("div.row", { style: { gap: "8px", flexWrap: "wrap", alignItems: "end" } },
      follow ? h("label.field", { style: { margin: 0, flex: "1 1 160px" } }, h("span.small", "موعد المتابعة القادم"), follow) : null,
      h("button.btn.btn-primary.btn-sm", { type: "button", "data-testid": "tl-add", onclick: add }, icon("plus"), "سجّل"))), list), reload: load };
}

// ===================== offers: free months / next-invoice discount =====================
export function grantSheet({ api, business, onDone }) {
  let kind = "free_months";
  const months = h("input", { type: "number", min: 1, max: 12, value: 1, inputmode: "numeric", "data-testid": "grant-months", style: { maxWidth: "7em" } });
  const pct = h("input", { type: "number", min: 0, max: 100, value: business.next_discount_pct || 10, inputmode: "numeric", "data-testid": "grant-pct", style: { maxWidth: "7em" } });
  const note = h("input", { maxlength: 120, placeholder: "السبب (اختياري): مثلاً عميل مميز، أو تعويض عن عطل", "data-testid": "grant-note" });
  const mBox = field("عدد الأشهر المجانية", months, "تُضاف على تاريخ الانتهاء الحالي (أو من اليوم إذا كان منتهياً). وإذا كان في تجربة تُمدّد التجربة.");
  const pBox = field("نسبة الخصم ٪", pct, "تُحفظ للعميل وتظهر تلقائياً في فاتورته القادمة، وتنتهي بعد استخدامها. اكتب ٠ لإلغائها.");
  pBox.hidden = true;
  const seg = h("div.seg", { role: "group", "aria-label": "نوع العرض" }, [["free_months", "أشهر مجانية", "gift"], ["discount", "خصم على الفاتورة القادمة", "discount"]].map(([k, l, ic]) =>
    h("button", { type: "button", "aria-pressed": String(k === kind), "data-grant": k, onclick: (e) => {
      kind = k; seg.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === e.currentTarget))); mBox.hidden = k !== "free_months"; pBox.hidden = k !== "discount"; } }, icon(ic), l)));
  const cur = business.next_discount_pct > 0 ? h("div.banner", icon("discount"), h("span", `محفوظ له الآن خصم ${num(business.next_discount_pct)}٪ على الفاتورة القادمة${business.next_discount_note ? ` (${business.next_discount_note})` : ""}`)) : null;
  return openSheet({ title: `عرض خاص · ${business.name}`, body: [cur, seg, mBox, pBox, field("ملاحظة", note)],
    actions: [{ id: "grant-save", label: "طبّق العرض", primary: true, onClick: async (close) => {
      try {
        const r = await api.admin("grant", { business_id: business.id, grant: kind === "free_months" ? { kind, months: Math.floor(+months.value), note: note.value } : { kind, pct: +pct.value, note: note.value } });
        close(); toast(kind === "free_months" ? "أُضيفت الأشهر المجانية" : +pct.value > 0 ? "حُفظ الخصم للفاتورة القادمة" : "أُلغي الخصم"); onDone?.(r);
      } catch (x) { toast(errorText(x), { error: true }); }
    } }, { label: "إلغاء", ghost: true }] });
}

// ===================== the tab =====================
const SECTIONS = [["leads", "العملاء المحتملون", "target-arrow"], ["collect", "التحصيل والمديونيات", "cash-banknote"], ["renew", "التجديدات", "refresh"]];

export function followView({ api, openClient, newQuote, start = null }) {
  let section = start?.section ?? store.get("dawri.follow.section") ?? "leads";
  let d = null, stageFilter = "open";
  const root = h("div.follow", { "data-testid": "follow" }, h("p.muted", "جارٍ التحميل…"));
  const load = async () => { d = await api.admin("crm"); draw(); };
  const run = async (fn, ok) => { try { const r = await fn(); if (ok) toast(ok); await load(); return r; } catch (x) { toast(errorText(x), { error: true }); throw x; } };

  function draw() {
    const open = d.leads.filter((l) => !["won", "lost"].includes(l.stage));
    const due = d.leads.filter((l) => l.next_follow_up && l.next_follow_up <= d.today && !["won", "lost"].includes(l.stage));
    const late = d.receivables.filter((r) => r.days_late > 0);
    const soon = d.renewals.filter((r) => r.days_left >= 0 && r.days_left <= d.renewal.days);
    fill(root,
      h("div.sales-kpis",
        tile("target-arrow", "فرص مفتوحة", num(open.length), sar(open.reduce((a, l) => a + Number(l.expected_value ?? 0), 0)) + " شهرياً"),
        tile("calendar-due", "متابعات اليوم", num(due.length), due.length ? "لا تأجّلها" : "ما عليك شي اليوم", due.length ? "warn" : null),
        tile("clock-dollar", "متأخر السداد", sar(late.reduce((a, r) => a + Number(r.total), 0)), `${num(late.length)} فاتورة`, late.length ? "warn" : null),
        tile("refresh", `تجديدات خلال ${num(d.renewal.days)} أيام`, num(soon.length), soon.filter((r) => !r.reminded_at).length ? `${num(soon.filter((r) => !r.reminded_at).length)} بدون تذكير` : "كلها مذكّرة")),
      h("nav.sales-nav", { role: "tablist", "aria-label": "أقسام المتابعة" }, SECTIONS.map(([k, l, ic]) =>
        h("button", { type: "button", role: "tab", "aria-selected": String(section === k), "data-follow": k, onclick: () => { section = k; store.set("dawri.follow.section", k); draw(); } }, icon(ic), h("span", l), newBadge()))),
      h("div.sales-body", section === "leads" ? leadsSection() : section === "collect" ? collectSection() : renewSection()));
  }
  const tile = (ic, label, value, sub, tone) => h(`div.s-tile${tone ? "." + tone : ""}`, icon(ic), h("span", label), h("b", value), h("small", sub));

  // ---------- leads / pipeline ----------
  function leadsSection() {
    const shown = d.leads.filter((l) => stageFilter === "all" || (stageFilter === "open" ? !["won", "lost"].includes(l.stage) : l.stage === stageFilter));
    const cols = STAGES.filter(([k]) => stageFilter === "all" || (stageFilter === "open" ? !["won", "lost"].includes(k) : k === stageFilter));
    const card = (l) => h("button.lead-card", { type: "button", "data-lead": l.name, onclick: () => leadSheet(l) },
      h("b", l.name), h("small.muted", [CATS[l.category], l.contact_name, l.source].filter(Boolean).join(" · ") || "—"),
      h("div.lead-meta", l.expected_value ? h("span.badge", sar(l.expected_value)) : null,
        l.next_follow_up ? h(`span.badge${l.next_follow_up <= d.today && !["won", "lost"].includes(l.stage) ? ".danger" : ""}`, icon("calendar-due"), l.next_follow_up < d.today ? "متابعة متأخرة" : l.next_follow_up === d.today ? "تابعه اليوم" : dt(l.next_follow_up)) : null,
        l.quotes?.length ? h("span.badge", icon("file-dollar"), l.quotes[0].number) : null));
    return [
      h("div.sales-bar",
        h("button.btn.btn-primary", { type: "button", "data-testid": "new-lead", onclick: () => leadEditor() }, icon("user-plus"), "عميل محتمل جديد"),
        h("div.chips", [["open", "المفتوحة"], ["all", "الكل"], ["won", "مشترك"], ["lost", "خسرناه"]].map(([k, l]) =>
          h("button.chip", { type: "button", "aria-pressed": String(stageFilter === k), onclick: () => { stageFilter = k; draw(); } }, l)))),
      shown.length || d.leads.length ? h("div.pipeline", { "data-testid": "pipeline" }, cols.map(([k, l, ic]) => {
        const items = shown.filter((x) => x.stage === k);
        return h("section.pipe-col", { "data-stage": k }, h("header", icon(ic), h("b", l), h("span.badge", num(items.length))),
          items.length ? items.map(card) : h("p.muted.small.pipe-empty", "—"));
      })) : null,
      !d.leads.length ? h("div.empty-doc", icon("target-arrow"), h("b", "سجّل أول عميل محتمل"), h("span", "أي محل كلمته أو زرته أو سأل عنك: سجّله هنا، وحدّد متى تتابعه. لما ترسل له عرض سعر وينقبل، ينتقل لحاله إلى «مشترك».")) : null];
  }

  function leadEditor(l = null) {
    const v = (k) => l?.[k] ?? "";
    const name = h("input", { maxlength: 80, value: v("name"), placeholder: "مثال: حلاق الفخامة", "data-testid": "lead-name" });
    const contact = h("input", { maxlength: 80, value: v("contact_name") });
    const phone = h("input", { type: "tel", dir: "ltr", value: v("phone"), placeholder: "05xxxxxxxx", "data-testid": "lead-phone" });
    const email = h("input", { type: "email", dir: "ltr", value: v("email") });
    const cat = h("select", Object.entries(CATS).map(([k, t]) => h("option", { value: k, selected: k === (l?.category ?? "barber") }, t)));
    const city = h("input", { maxlength: 60, value: l?.city ?? "الرياض" });
    const source = h("input", { maxlength: 60, value: v("source"), placeholder: "زيارة، إنستقرام، توصية…", list: "lead-sources" });
    const value = h("input", { type: "number", min: 0, value: l?.expected_value ?? 399, inputmode: "numeric" });
    const follow = h("input", { type: "date", value: v("next_follow_up") });
    const notes = h("textarea", { rows: 2, maxlength: 1000 }, v("notes"));
    return openSheet({ title: l ? `تعديل ${l.name}` : "عميل محتمل جديد", body: [
      field("اسم المحل *", name), h("div.grid2", field("اسم المسؤول", contact), field("الجوال", phone)),
      h("div.grid2", field("النشاط", cat), field("المدينة", city)), h("div.grid2", field("من وين عرفنا", source), field("القيمة المتوقعة شهرياً (ر.س)", value)),
      field("موعد المتابعة", follow), field("ملاحظات", notes), field("البريد", email),
      h("datalist", { id: "lead-sources" }, ["زيارة ميدانية", "إنستقرام", "سناب", "تيك توك", "توصية عميل", "معرض", "اتصال وارد", "الموقع"].map((x) => h("option", { value: x })))],
      actions: [{ id: "lead-save", label: "احفظ", primary: true, onClick: async (close) => {
        if (name.value.trim().length < 2) { toast("اكتب اسم المحل", { error: true }); return; }
        await run(() => api.admin("lead_save", { lead: { id: l?.id, name: name.value, contact_name: contact.value, phone: phone.value, email: email.value, category: cat.value,
          city: city.value, source: source.value, expected_value: value.value, next_follow_up: follow.value, notes: notes.value, plan: l?.plan } }), l ? "حُفظ" : "أُضيف العميل المحتمل");
        close();
      } }, { label: "إلغاء", ghost: true }] });
  }

  function leadSheet(l) {
    const tl = timelineBox({ api, leadId: l.id, onChange: load });
    const stages = h("div.chips.stage-pick", { role: "group", "aria-label": "المرحلة" }, STAGES.map(([k, t, ic]) => h("button.chip", { type: "button", "aria-pressed": String(l.stage === k), "data-stage": k,
      onclick: async () => {
        if (k === l.stage) return;
        let reason = null;
        if (k === "lost") { reason = prompt("ليش خسرناه؟ (السعر، التوقيت، اختار منافس…)") ?? null; if (reason === null) return; }
        const r = await run(() => api.admin("lead_stage", { lead_id: l.id, stage: k, reason }), `انتقل إلى «${t}»`);
        Object.assign(l, r.lead); stages.querySelectorAll(".chip").forEach((c) => c.setAttribute("aria-pressed", String(c.dataset.stage === k))); tl.reload();
      } }, icon(ic), t)));
    const wa = l.phone ? h("a.btn.btn-sm.btn-wa", { href: waLink(l.phone, `السلام عليكم${l.contact_name ? ` ${l.contact_name}` : ""}، معك فريق «جاي» لتنظيم الطابور في ${l.name}.`), target: "_blank", rel: "noopener" }, icon("brand-whatsapp"), "واتساب") : null;
    openSheet({ title: l.name, body: [
      h("div.banner", icon("id-badge-2"), h("span", [CATS[l.category], l.contact_name, l.phone, l.city, l.source && `المصدر: ${l.source}`].filter(Boolean).join(" · ") || "—")),
      l.lost_reason && l.stage === "lost" ? h("div.banner.warn", icon("mood-sad"), h("span", `سبب الخسارة: ${l.lost_reason}`)) : null,
      h("div.field", h("span", "المرحلة"), stages),
      h("div.row", { style: { gap: "8px", flexWrap: "wrap" } },
        h("button.btn.btn-sm", { type: "button", "data-testid": "lead-quote", onclick: () => { document.querySelector(".sheet-backdrop")?.click();
          newQuote({ customer_name: l.name, contact_name: l.contact_name ?? "", phone: l.phone ?? "", email: l.email ?? "", category: l.category ?? "barber", plan: l.plan ?? undefined, lead_id: l.id }); } }, icon("file-dollar"), "عرض سعر"),
        wa, l.phone ? h("a.btn.btn-sm", { href: `tel:${l.phone}` }, icon("phone"), "اتصال") : null,
        l.business_id ? h("button.btn.btn-sm", { type: "button", onclick: () => { document.querySelector(".sheet-backdrop")?.click(); openClient(l.business_id); } }, icon("building-store"), l.business_name ?? "المحل") : null,
        h("button.btn.btn-sm.btn-ghost", { type: "button", onclick: () => { document.querySelector(".sheet-backdrop")?.click(); leadEditor(l); } }, icon("edit"), "تعديل")),
      l.quotes?.length ? h("div.list", l.quotes.map((q) => h("div.list-item", icon("file-dollar"), h("span.grow", q.number), h("span.badge", sar(q.total))))) : null,
      tl.el],
      actions: [{ label: "إغلاق", primary: true }, { id: "lead-delete", label: "حذف", danger: true, onClick: async (close) => {
        if (!confirm(`تحذف «${l.name}» وسجله؟`)) return; await run(() => api.admin("lead_delete", { lead_id: l.id }), "حُذف"); close(); } }] });
  }

  // ---------- collection ----------
  function collectSection() {
    const rs = d.receivables;
    const bucket = (r) => (r.days_late <= 0 ? "current" : r.days_late <= 30 ? "b30" : r.days_late <= 60 ? "b60" : "b90");
    const B = [["current", "لم يحن موعدها"], ["b30", "متأخرة حتى ٣٠ يوم"], ["b60", "٣١ – ٦٠ يوم"], ["b90", "أكثر من ٦٠ يوم"]];
    const sum = (k) => rs.filter((r) => bucket(r) === k).reduce((a, r) => a + Number(r.total), 0);
    return [
      h("div.aging", { "data-testid": "aging" }, B.map(([k, l]) => h(`div.age.${k}`, h("span", l), h("b", sar(sum(k))), h("small", `${num(rs.filter((r) => bucket(r) === k).length)} فاتورة`)))),
      rs.length ? h("div.doc-list", { "data-testid": "receivables" }, rs.map((r) => h("div.doc-row.debt", { "data-invoice": r.number },
        h("span.dr-main", h("b", r.business_name ?? "—"), h("small", `${r.number} · الاستحقاق ${dt(r.due_date)}${r.remind_count ? ` · ذكّرته ${num(r.remind_count)} مرة، آخرها ${dt(r.reminded_at)}` : ""}`)),
        h("span.dr-amt", sar(r.total)),
        h(`span.badge${r.days_late > 30 ? ".danger" : r.days_late > 0 ? ".warn" : ""}`, r.days_late > 0 ? `متأخرة ${num(r.days_late)} يوم` : "في موعدها"),
        h("div.row", { style: { gap: "6px", flexWrap: "nowrap" } },
          h("button.btn.btn-sm.btn-wa", { type: "button", "data-testid": "remind-debt", onclick: () => remind({ invoice_id: r.id }, r.phone, debtText(r)) }, icon("brand-whatsapp"), "ذكّره"),
          r.business_id ? h("button.btn.btn-sm.btn-ghost", { type: "button", onclick: () => openClient(r.business_id), title: "ملف العميل" }, icon("user")) : null))))
        : h("div.empty-doc", icon("mood-happy"), h("b", "ما فيه مبالغ مستحقة"), h("span", "كل الفواتير مدفوعة. الفواتير غير المدفوعة تظهر هنا مع أيام التأخير وزر «ذكّره».")),
      h("p.muted.small", "«ذكّره» يفتح واتساب برسالة جاهزة لرقم العميل، وتُسجَّل في سجله. لما يحوّل، سجّل الدفع من «المبيعات ← الفواتير».")];
  }

  // ---------- renewals ----------
  function renewSection() {
    const r = d.renewal;
    const list = d.renewals;
    const tpl = h("input", { dir: "ltr", value: r.template ?? "", placeholder: "renewal_reminder", "data-testid": "renew-template" });
    const days = h("input", { type: "number", min: 1, max: 60, value: r.days, style: { maxWidth: "6em" } });
    const auto = h("input", { type: "checkbox", checked: r.auto, "data-testid": "renew-auto" });
    return [
      list.length ? h("div.doc-list", { "data-testid": "renewals" }, list.map((x) => h("div.doc-row.debt", { "data-renew": x.name },
        h("span.dr-main", h("b", x.name), h("small", `${x.kind === "trial" ? "تجربة" : "اشتراك"} · ينتهي ${dt(x.ends_at)}${x.reminded_at ? ` · ذُكّر ${dt(x.reminded_at)}` : ""}`)),
        x.next_discount_pct > 0 ? h("span.badge", icon("discount"), `${num(x.next_discount_pct)}٪`) : h("span"),
        h(`span.badge${x.days_left < 0 ? ".danger" : x.days_left <= 3 ? ".warn" : ""}`, x.days_left < 0 ? `انتهى من ${num(-x.days_left)} يوم` : x.days_left === 0 ? "ينتهي اليوم" : `باقي ${num(x.days_left)} يوم`),
        h("div.row", { style: { gap: "6px", flexWrap: "nowrap" } },
          h("button.btn.btn-sm.btn-wa", { type: "button", "data-testid": "remind-renew", onclick: () => remind({ business_id: x.business_id }, x.phone, renewText(x)) }, icon("brand-whatsapp"), "ذكّره"),
          h("button.btn.btn-sm.btn-ghost", { type: "button", onclick: () => openClient(x.business_id), title: "ملف العميل" }, icon("user"))))))
        : h("div.empty-doc", icon("calendar-check"), h("b", "ما فيه تجديدات قريبة"), h("span", "الاشتراكات والتجارب اللي تنتهي خلال ٣٠ يوم (أو انتهت قريباً) تظهر هنا.")),
      h("section.set-card", { "data-testid": "renew-settings" }, h("h3", icon("robot"), "التذكير التلقائي عبر واتساب", newBadge()),
        h("p.muted.small", "واتساب الرسمي (Meta) ما يسمح ترسل للعميل أول رسالة إلا بقالب معتمد. أنشئ قالباً من نوع «Utility» في مدير واتساب للأعمال، نصّه مثلاً: «السلام عليكم، اشتراك {{1}} في جاي ينتهي {{2}}. ردّ علينا لنجدد لك.» وبعد اعتماده اكتب اسمه هنا. حتى ذلك الوقت استخدم زر «ذكّره» (رسالة جاهزة بضغطة)."),
        h("div.grid2", field("اسم القالب المعتمد", tpl, "حروف إنجليزية صغيرة وأرقام و _ فقط"), field("ذكّر قبل الانتهاء بـ (يوم)", days)),
        h("label.check", auto, h("span", "أرسل التذكير تلقائياً كل ساعة لمن يقترب انتهاؤه (مرة واحدة لكل فترة)")),
        !r.whatsapp_ready ? h("div.banner.warn", icon("alert-triangle"), h("span", "واتساب غير مربوط بعد: أكمل بياناته من «نظرة عامة ← واتساب» أولاً، وإلا ما يُرسل شي تلقائياً.")) : null,
        h("button.btn.btn-primary.btn-sm", { type: "button", "data-testid": "renew-save", onclick: async () => {
          if (auto.checked && !tpl.value.trim()) { toast("اكتب اسم القالب المعتمد من Meta أولاً، وبعدها فعّل الإرسال التلقائي", { error: true }); tpl.focus(); return; }
          if (tpl.value.trim() && !/^[a-z0-9_]{1,60}$/.test(tpl.value.trim().toLowerCase())) { toast("اسم القالب: حروف إنجليزية صغيرة وأرقام و _ فقط، مثل renewal_reminder", { error: true }); tpl.focus(); return; }
          await run(() => api.admin("renewal_settings_save", { settings: { template: tpl.value, days: +days.value, auto: auto.checked } }), "حُفظت إعدادات التذكير");
        } }, icon("device-floppy"), "احفظ"))];
  }

  async function remind(target, phone, text) {
    if (!waNumber(phone)) {
      openSheet({ title: "ما فيه رقم جوال صحيح", body: [h("p", "أضف جوال المحل من ملف العميل أولاً، أو انسخ الرسالة وأرسلها بنفسك:"), h("pre.msg-copy", text)],
        actions: [{ label: "انسخ الرسالة", primary: true, onClick: async (c) => { try { await navigator.clipboard.writeText(text); toast("نُسخت"); } catch { /* manual */ } await run(() => api.admin("remind", { remind: { ...target, channel: "copy" } })); c(); } }, { label: "إغلاق", ghost: true }] });
      return;
    }
    window.open(waLink(phone, text), "_blank", "noopener");
    await run(() => api.admin("remind", { remind: target }), "فُتح واتساب، وسُجّل التذكير في سجل العميل");
  }

  load().catch((x) => fill(root, h("p.err", errorText(x))));
  return root;
}

/** A small «ما الجديد» card for the overview: what was added and where. */
export function whatsNewCard(go) {
  if (!isNew() || store.get("dawri.admin.whatsnew.crm1")) return null;
  const items = [["timeline", "سجل كامل لكل عميل", "كل مكالمة وملاحظة وفاتورة ودفعة وتغيير في الاشتراك، في مكان واحد داخل ملف العميل.", "shops"],
    ["cash-banknote", "التحصيل والمديونيات", "الفواتير غير المدفوعة مع أيام التأخير، وزر «ذكّره» برسالة واتساب جاهزة.", "follow:collect"],
    ["refresh", "تذكير التجديد", "الاشتراكات والتجارب القريبة من الانتهاء، والتذكير بضغطة أو تلقائياً بقالب واتساب معتمد.", "follow:renew"],
    ["target-arrow", "العملاء المحتملون ومراحل البيع", "من «جديد» إلى «مشترك»، مع موعد المتابعة، وينتقل لحاله لما ينقبل عرض السعر.", "follow:leads"],
    ["gift", "خصومات وأشهر مجانية", "من ملف العميل: «عرض خاص» يمدّد الاشتراك أو يحفظ خصماً لفاتورته القادمة.", "shops"]];
  const el = h("section.card.whats-new", { "data-testid": "whats-new" },
    h("header.wn-head", h("h2", icon("sparkles"), "إضافات جديدة في لوحة التحكم", h("span.badge-new", "جديد")),
      h("button.btn.btn-ghost.btn-sm", { type: "button", "aria-label": "إخفاء", onclick: () => { store.set("dawri.admin.whatsnew.crm1", true); el.remove(); } }, icon("x"))),
    h("div.wn-grid", items.map(([ic, t, s, to]) => h("button.wn-item", { type: "button", onclick: () => go(to) }, icon(ic), h("b", t), h("small", s)))));
  return el;
}
