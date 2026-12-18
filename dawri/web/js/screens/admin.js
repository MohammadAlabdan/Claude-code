// Platform admin /admin: an insights dashboard (KPIs, revenue, trends, customers, risk, marketing tips, reports)
// plus the shops table with plan / dates / active controls and a read-only branch view.
import { h, icon, card, skeleton, fill, store } from "../ui/dom.js";
import { num, date, errorText, hourLabel, WEEKDAYS } from "../i18n.js";
import { openSheet } from "../ui/sheet.js";
import { toast } from "../ui/toast.js";
import { requireSession } from "./auth.js";
import { BarChart } from "../ui/charts.js";
import { subscriptionEnd, riyadhToday } from "../ui/subscription.js";
import { salesView } from "./admin-sales.js";
import { followView, timelineBox, grantSheet, newBadge, whatsNewCard } from "./admin-crm.js";

const PLAN_AR = { basic: "الأساسية", growth: "النمو", full: "المتكاملة", seasonal: "المواسم" };
const CAT_AR = { cafe: "مقاهي", restaurant: "مطاعم", bakery: "مخابز", barber: "حلاقين", salon: "مشاغل وصالونات", clinic: "عيادات", lab: "مختبرات",
  carwash: "مغاسل سيارات", phone_repair: "صيانة جوالات", nursery: "حضانات وروضات", kids_sports: "أكاديميات رياضة أطفال", other: "أخرى" };
const STATUS_AR = { trial: "تجريبي مؤقت", active: "نشط", inactive: "غير نشط" };
const UNIT_AR = { day: "يوم", month: "شهر", year: "سنة" };
const REASON_AR = { long_wait: "طول الانتظار", quality: "جودة الخدمة", treatment: "التعامل", price: "السعر", other: "أخرى" };
const TABS = [["overview", "نظرة عامة", "layout-dashboard"], ["shops", "المحلات", "building-store"], ["customers", "العملاء", "users"], ["tips", "نصائح وتقارير", "bulb"], ["sales", "المبيعات", "receipt"], ["follow", "المتابعة", "target-arrow", true]];
const sar = (n) => `${num(Math.round(n ?? 0).toLocaleString("en-US"))} ر.س`;
const pct = (n) => (n == null ? "—" : `${num(n)}٪`);

export async function render(ctx) {
  const { api, shell } = ctx;
  await requireSession(ctx, { title: "لوحة الإدارة", lead: "للمسؤول عن منصة جاي فقط.", redirect: "/admin" });
  shell.setTitle("لوحة المنصة");
  // a dashboard needs room: widen the app frame on this screen only
  shell.app.classList.add("wide");
  ctx.onCleanup?.(() => shell.app.classList.remove("wide"));
  fill(shell.content, ...skeleton(3));

  let tab = store.get("dawri.admin.tab") ?? "overview";
  let days = store.get("dawri.admin.days") ?? 30;
  let list, ins, includeDemo = store.get("dawri.admin.demo");
  let query = "", filter = "all", salesStart = null, followStart = null;

  async function load() {
    const [l, first] = await Promise.all([api.admin("list"), api.admin("insights", { days, include_demo: includeDemo === true })]);
    list = l.businesses;
    ins = first;
    // nothing real yet: show the demo shops instead of an empty board
    if (includeDemo == null && ins.kpi.businesses === 0 && ins.kpi.demo > 0) {
      includeDemo = true;
      ins = await api.admin("insights", { days, include_demo: true });
    }
  }
  try { await load(); } catch (e) {
    fill(shell.content, h("div.empty", icon("shield-off"), h("p", errorText(e)), h("button.btn", { type: "button", onclick: async () => { await api.auth.signOut(); ctx.rerender(); } }, "دخول بحساب آخر")));
    return;
  }
  const reload = async () => { fill(body, ...skeleton(2)); try { await load(); } catch (e) { toast(errorText(e), { error: true }); } draw(); };

  const root = h("div.adm");
  const body = h("div.stack", { style: { gap: "16px" } });
  fill(shell.content, root);
  const me = (await api.auth.session())?.user ?? {};
  const sharedLogin = /@demo\.dawri\.app$/i.test(me.email ?? "");

  async function account() {
    const email = h("input", { type: "email", dir: "ltr", value: sharedLogin ? "" : (me.email ?? ""), placeholder: "بريدك الخاص", "data-testid": "acc-email", autocomplete: "email" });
    const cur = h("input", { type: "password", dir: "ltr", "data-testid": "acc-current", autocomplete: "current-password" });
    const pass = h("input", { type: "password", dir: "ltr", minlength: 10, placeholder: "١٠ أحرف على الأقل", "data-testid": "acc-pass", autocomplete: "new-password" });
    const pass2 = h("input", { type: "password", dir: "ltr", "data-testid": "acc-pass2", autocomplete: "new-password" });
    const err = h("p.err", { hidden: true });
    await openSheet({ title: "حسابي", body: [
      h("p.muted.small", "الحساب الحالي: ", h("b", { dir: "ltr" }, me.email ?? "")),
      h("label.field", h("span", "البريد"), email),
      h("label.field", h("span", "كلمة المرور الجديدة"), pass),
      h("label.field", h("span", "أعد كتابة كلمة المرور الجديدة"), pass2),
      h("label.field", h("span", "كلمة المرور الحالية (للتأكيد)"), cur), err],
      actions: [{ id: "save-account", label: "احفظ", primary: true, onClick: async (close) => {
        const e = email.value.trim().toLowerCase();
        if (!/^\S+@\S+\.\S+$/.test(e)) return fieldErr(err, "اكتب بريداً صحيحاً");
        if (sharedLogin && /@demo\.dawri\.app$/.test(e)) return fieldErr(err, "اكتب بريدك الخاص، لا بريد التجربة");
        if (sharedLogin && !pass.value) return fieldErr(err, "اختر كلمة مرور جديدة خاصة بك");
        if (pass.value && pass.value.length < 10) return fieldErr(err, "كلمة المرور الجديدة ١٠ أحرف على الأقل");
        if (pass.value !== pass2.value) return fieldErr(err, "كلمتا المرور غير متطابقتين");
        if (!cur.value) return fieldErr(err, "اكتب كلمة المرور الحالية");
        try {
          await api.auth.updateAccount({ current_password: cur.value, email: e !== me.email ? e : undefined, password: pass.value || undefined });
          close(); toast("حُفظ حسابك. ادخل بعد اليوم ببريدك وكلمة مرورك الجديدة"); ctx.rerender();
        } catch (x) { fieldErr(err, errorText(x)); }
      } }, { label: "إلغاء", ghost: true }] });
  }

  function toolbar() {
    return h("div.adm-bar",
      h("div.seg", { role: "tablist", "aria-label": "أقسام اللوحة" }, TABS.map(([k, label, ic, fresh]) => h("button", { type: "button", role: "tab", "aria-selected": String(tab === k), "aria-pressed": String(tab === k), "data-tab": k,
        onclick: () => { tab = k; store.set("dawri.admin.tab", k); draw(); } }, icon(ic), h("span", label), fresh ? newBadge() : null))),
      h("div.adm-filters",
        h("label.adm-select", h("span.sr", "الفترة"), h("select", { "aria-label": "الفترة", onchange: (e) => { days = +e.target.value; store.set("dawri.admin.days", days); reload(); } },
          [[7, "آخر ٧ أيام"], [30, "آخر ٣٠ يوم"], [90, "آخر ٩٠ يوم"]].map(([v, l]) => h("option", { value: v, selected: v === days }, l)))),
        h("label.check.small", h("input", { type: "checkbox", checked: includeDemo === true, "data-testid": "admin-demo", onchange: (e) => { includeDemo = e.target.checked; store.set("dawri.admin.demo", includeDemo); reload(); } }),
          h("span", "تضمين المحلات التجريبية")),
        h("button.btn.btn-ghost.btn-sm", { type: "button", "data-testid": "my-account", onclick: account }, icon("user-cog"), "حسابي"),
        h("button.btn.btn-ghost.btn-sm", { type: "button", onclick: async () => { await api.auth.signOut(); ctx.rerender(); } }, icon("logout"), "خروج")));
  }

  function sharedWarning() {
    return sharedLogin ? h("div.banner.danger.adm-warn", { role: "alert", "data-testid": "shared-login" }, icon("alert-triangle"),
      h("div", h("b", "أنت داخل بحساب التجربة المشترك"), h("span", "كلمة مروره منشورة. غيّر البريد وكلمة المرور الآن، وبعدها لا يقدر أحد غيرك يدخل.")),
      h("button.btn.btn-primary.btn-sm", { type: "button", onclick: account }, "غيّرها الآن")) : null;
  }

  function draw() {
    fill(root, toolbar(), sharedWarning(), body);
    const k = ins.kpi;
    const banner = k.includes_demo && k.demo ? h("div.banner", icon("flask"), h("span", `الأرقام تشمل ${num(k.demo)} محلات تجريبية. ألغِ «تضمين المحلات التجريبية» لترى المشتركين الحقيقيين فقط.`)) : null;
    if (tab === "overview") fill(body, whatsNewCard(go), banner, ...overview());
    else if (tab === "follow") { fill(body, followView({ api, openClient, newQuote: (quote) => toSales({ quote }), start: followStart })); followStart = null; }
    else if (tab === "shops") fill(body, ...shops());
    else if (tab === "sales") { fill(body, salesView({ api, reload, start: salesStart })); salesStart = null; }
    else if (tab === "customers") fill(body, banner, ...customers());
    else fill(body, banner, ...tipsAndReports());
  }

  // ---------- pieces ----------
  const delta = (cur, prev) => {
    if (!prev) return null;
    const d = Math.round((100 * (cur - prev)) / prev);
    return h(`span.kpi-d.${d >= 0 ? "up" : "down"}`, { "aria-label": `${d >= 0 ? "زيادة" : "نقص"} ${Math.abs(d)}٪ عن الفترة السابقة` }, d >= 0 ? "▲ " : "▼ ", `${num(Math.abs(d))}٪`);
  };
  const kpi = (label, value, { sub, d, ic, tone } = {}) => h(`div.kpi${tone ? "." + tone : ""}`,
    h("div.kpi-top", h("span.kpi-l", label), ic ? icon(ic) : null), h("b.kpi-v", value), h("div.kpi-s", d ?? null, sub ? h("span", sub) : null));

  /** Horizontal bars, one hue; label on the right, value on the left; hover shows exact numbers. */
  const hbars = (rows, { value, label, fmt = num, note } = {}) => {
    const max = Math.max(1, ...rows.map(value));
    return h("div.hbars", rows.length ? rows.map((r) => h("div.hb", { title: `${label(r)}: ${fmt(value(r))}${note ? " · " + note(r) : ""}` },
      h("span.hb-l", label(r)), h("span.hb-t", h("i", { style: { width: `${Math.max(2, (100 * value(r)) / max)}%` } })), h("span.hb-v", fmt(value(r)))))
      : h("p.muted.small", "لا توجد بيانات في هذه الفترة"));
  };

  /** Daily trend: one series, 2px line, hover a day to read its numbers. */
  function trend(daily) {
    const NS = "http://www.w3.org/2000/svg", w = 960, H = 220, padL = 34, padB = 24;
    const el = (t, a = {}, ...kids) => { const e = document.createElementNS(NS, t); for (const [k2, v] of Object.entries(a)) e.setAttribute(k2, v); kids.forEach((c) => e.append(c)); return e; };
    const vals = daily.map((d) => d.tickets), max = Math.max(1, ...vals);
    const x = (i) => padL + (daily.length === 1 ? 0 : (i * (w - padL - 8)) / (daily.length - 1)), y = (v) => H - padB - (v / max) * (H - padB - 12);
    const svg = el("svg", { viewBox: `0 0 ${w} ${H}`, class: "chart adm-trend", role: "img", "aria-label": `التذاكر اليومية: أعلى يوم ${max}` });
    [0, 0.5, 1].forEach((f) => { svg.append(el("line", { class: "grid", x1: padL, x2: w, y1: y(max * f), y2: y(max * f) })); svg.append(el("text", { x: 0, y: y(max * f) + 4 }, document.createTextNode(num(Math.round(max * f))))); });
    const d = vals.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
    svg.append(el("path", { class: "area", d: `${d}L${x(vals.length - 1)},${H - padB}L${x(0)},${H - padB}Z` }), el("path", { class: "line", d }));
    const step = Math.max(1, Math.ceil(daily.length / 6));
    daily.forEach((p, i) => {
      if (i % step === 0 || i === daily.length - 1) svg.append(el("text", { x: x(i), y: H - 4, "text-anchor": "middle" }, document.createTextNode(date(p.day).replace(/\s\d{4}$/, ""))));
      const hit = el("rect", { class: "hit", x: x(i) - (w / daily.length) / 2, y: 0, width: w / daily.length, height: H - padB });
      hit.append(el("title", {}, document.createTextNode(`${date(p.day)}: ${p.tickets} تذكرة · خُدم ${p.served}`)));
      svg.append(hit);
    });
    svg.append(el("circle", { class: "dot", cx: x(vals.length - 1), cy: y(vals.at(-1) ?? 0), r: 4 }));
    return svg;
  }

  function overview() {
    const k = ins.kpi, peakHour = ins.hourly.indexOf(Math.max(...ins.hourly));
    return [
      h("div.adm-kpis",
        kpi("الدخل الشهري المتكرر", sar(k.mrr_sar), { ic: "cash", tone: "hero", sub: k.mrr_potential_sar ? `+ ${sar(k.mrr_potential_sar)} محتمل من التجارب` : "من الاشتراكات المدفوعة" }),
        kpi("المحلات النشطة", num(k.active), { ic: "building-store", sub: `${num(k.paying)} مدفوع · ${num(k.trials)} تجربة` }),
        kpi("التذاكر", num(k.tickets), { ic: "ticket", d: delta(k.tickets, k.tickets_prev), sub: `${num(k.tickets_today)} اليوم` }),
        kpi("متوسط الانتظار", k.avg_wait_min != null ? `${num(k.avg_wait_min)} د` : "—", { ic: "clock", sub: `من نداء الزبون عن بعد` }),
        kpi("رضا الزبائن", pct(k.satisfaction_pct), { ic: "mood-smile", sub: `${num(ins.feedback?.positive ?? 0)} تقييم إيجابي` }),
        kpi("زبائن طلعوا قبل دورهم", pct(k.left_pct), { ic: "door-exit", tone: k.left_pct > 8 ? "warn" : null, sub: "من حجوزات الطابور عن بعد" }),
        kpi("تجارب تنتهي خلال ٧ أيام", num(k.trials_ending_7d), { ic: "hourglass", tone: k.trials_ending_7d ? "warn" : null, sub: "فرصة تحويل لمدفوع" }),
        kpi("محلات جديدة", num(k.new_businesses), { ic: "sparkles", sub: `خلال الفترة · ${num(k.branches)} فرع` })),
      card("التذاكر اليومية على المنصة", "chart-line", trend(ins.daily), h("p.muted.small", `خُدم ${num(k.served)} زبون من ${num(k.tickets)} تذكرة. مرّر على أي يوم لتفاصيله.`)),
      h("div.adm-2",
        card("ساعات الذروة", "clock-hour-8", BarChart(ins.hourly, { labels: ins.hourly.map((_, i) => num(i)), every: 3, height: 110, title: "التذاكر حسب الساعة" }),
          h("p.small", icon("flame"), ` أعلى ساعة: ${hourLabel(peakHour)}`)),
        card("أيام الأسبوع", "calendar-week", BarChart(ins.weekday, { labels: WEEKDAYS.ar.map((d) => d.replace(/^ال/, "")), every: 1, height: 110, title: "التذاكر حسب اليوم" }),
          h("p.small", icon("calendar-star"), ` أنشط يوم: ${WEEKDAYS.ar[ins.weekday.indexOf(Math.max(...ins.weekday))]}`))),
      h("div.adm-2",
        card("الباقات والدخل", "receipt", hbars(ins.plans, { label: (r) => `${PLAN_AR[r.plan] ?? r.plan} (${num(r.count)})`, value: (r) => r.mrr, fmt: sar })),
        card("القطاعات الأنشط", "category", hbars(ins.categories, { label: (r) => `${CAT_AR[r.category] ?? r.category} (${num(r.businesses)})`, value: (r) => r.tickets, note: () => "تذكرة" }))),
      card("أنشط المحلات", "trophy", h("div.list", ins.top.length ? ins.top.map((r, i) => h("div.list-item",
        h("span.rank", num(i + 1)), h("div.grow", h("div.title", r.name, r.is_demo ? h("span.badge", { style: { marginInlineStart: "6px" } }, "تجريبي") : null), h("div.muted.small", `${CAT_AR[r.category] ?? r.category} · ${PLAN_AR[r.plan] ?? r.plan}`)),
        h("div.center", h("b.num", num(r.tickets)), r.growth_pct != null ? h(`div.kpi-d.${r.growth_pct >= 0 ? "up" : "down"}`, r.growth_pct >= 0 ? "▲ " : "▼ ", `${num(Math.abs(r.growth_pct))}٪`) : null)))
        : [h("p.muted", "لا توجد تذاكر في هذه الفترة")])),
      api.system ? systemCard() : null,
      whatsappCard(),
    ];
  }

  // WhatsApp alerts: status, this month's usage, and the settings sheet (keys are typed here and never shown again)
  function whatsappCard() {
    const box = h("div.wa-box", h("p.muted.small", "جارٍ التحميل…"));
    const paint = async () => {
      let w;
      try { w = await api.admin("whatsapp"); } catch (x) { fill(box, h("p.err", errorText(x))); return; }
      const state = w.ready ? ["مفعّل", ""] : w.enabled ? ["ناقصه إعدادات", ".warn"] : ["موقوف", ".warn"];
      fill(box,
        h("div.list",
          h("div.list-item", icon("brand-whatsapp"), h("div.grow", h("div.title", "تنبيهات واتساب"),
            h("div.muted.small", w.display_number ? h("span", { dir: "ltr" }, "+" + w.display_number) : "ما أُضيف الرقم بعد")),
            h(`span.badge${state[1]}`, state[0])),
          h("div.list-item", icon("send"), h("div.grow", h("div.title", "هذا الشهر"),
            h("div.muted.small", `${num(w.month?.sent ?? 0)} رسالة · ${num(w.month?.linked ?? 0)} زبون ربط تذكرته · ${num(w.month?.failed ?? 0)} فشلت`)),
            h("b.num", { title: "تقدير أعلى بسعر الرسالة الخدمية في السعودية" }, sar(Math.round((w.month?.sent ?? 0) * 0.04))))),
        h("div.row", { style: { gap: "8px", flexWrap: "wrap" } },
          h("button.btn.btn-sm", { type: "button", "data-testid": "wa-settings", onclick: () => settings(w) }, icon("settings"), "الإعدادات"),
          h("span.muted.small", "التكلفة تقديرية: حوالي ٠٫٠٤ ريال للرسالة، والردود داخل ٢٤ ساعة من رسالة الزبون غالباً أرخص.")));
    };
    async function settings(w) {
      const f = (id, attrs) => h("input", { id, dir: "ltr", autocomplete: "off", ...attrs });
      const number = f("wa-number", { type: "tel", value: w.display_number ? "+" + w.display_number : "", placeholder: "05xxxxxxxx" });
      const pid = f("wa-pid", { value: w.phone_number_id ?? "", placeholder: "Phone number ID" });
      const token = f("wa-token", { type: "password", placeholder: w.has_token ? "محفوظ · اتركه فاضي إذا ما تغيّر" : "Access token" });
      const secret = f("wa-secret", { type: "password", placeholder: w.has_secret ? "محفوظ · اتركه فاضي إذا ما تغيّر" : "App secret" });
      const on = h("input", { type: "checkbox", id: "wa-enabled", checked: w.enabled });
      const hook = `${new URL(".", document.baseURI).href.replace(/\/$/, "")}/api/whatsapp`;
      const copy = (txt) => h("button.btn.btn-sm", { type: "button", onclick: async () => { try { await navigator.clipboard.writeText(txt); toast("نُسخ"); } catch { toast("انسخه يدوياً", { error: true }); } } }, icon("copy"), "نسخ");
      const err = h("p.err", { hidden: true });
      await openSheet({ title: "إعدادات واتساب", body: [
        h("p.muted.small", "من حساب ميتا للمطوّرين: WhatsApp ← API Setup، وApp settings ← Basic للـ App secret."),
        h("label.field", h("span", "رقم واتساب جاي"), number),
        h("label.field", h("span", "Phone number ID"), pid),
        h("label.field", h("span", "Access token (الدائم)"), token),
        h("label.field", h("span", "App secret"), secret),
        h("div.field", h("span", "رابط الـ Webhook (الصقه في ميتا)"), h("div.copy-row", h("code", hook), copy(hook))),
        h("div.field", h("span", "Verify token (الصقه في ميتا)"), h("div.copy-row", h("code", w.verify_token), copy(w.verify_token))),
        h("label.check", on, h("span", "شغّل تنبيهات واتساب للزبائن")), err],
        actions: [{ id: "wa-save", label: "احفظ", primary: true, onClick: async (close) => {
          try {
            const r = await api.admin("whatsapp_save", { whatsapp: { display_number: number.value, phone_number_id: pid.value.trim(),
              access_token: token.value.trim(), app_secret: secret.value.trim(), enabled: on.checked } });
            close(); toast(r.ready ? "حُفظت، والتنبيهات شغّالة" : on.checked ? "حُفظت، لكن باقي حقول ناقصة" : "حُفظت");
            paint();
          } catch (x) { fieldErr(err, x.extra?.field === "display_number" ? "اكتب رقم واتساب صحيح، مثل 05xxxxxxxx" : x.extra?.field === "phone_number_id" ? "Phone number ID أرقام فقط" : errorText(x)); }
        } }, { label: "إلغاء", ghost: true }] });
    }
    paint();
    return card("واتساب", "brand-whatsapp", box);
  }

  // health + daily backups (Netlify only): filled in after the board is drawn
  function systemCard() {
    const box = h("div.stack", { style: { gap: "10px" } }, h("p.muted.small", "جارٍ الفحص…"));
    const paint = async () => {
      try {
        const [hl, list] = await Promise.all([api.system.health(), api.system.backups().catch(() => [])]);
        const last = list[0];
        fill(box,
          h("div.list",
            h("div.list-item", icon(hl.db ? "circle-check" : "circle-x"), h("div.grow", h("div.title", "قاعدة البيانات"), h("div.muted.small", hl.db ? `تعمل · استجابة ${num(hl.db_ms)} مللي ثانية` : "لا تستجيب")),
              h(`span.badge${hl.db ? "" : ".danger"}`, hl.db ? "سليم" : "عطل")),
            h("div.list-item", icon(hl.backup_stale ? "alert-triangle" : "database-export"), h("div.grow", h("div.title", "آخر نسخة احتياطية"),
              h("div.muted.small", last ? `${last.key.slice(0, 10)} · ${num(last.rows ?? 0)} سجل · ${num(Math.round((last.bytes ?? 0) / 1024))} ك.ب` : "لا توجد نسخة بعد، أول نسخة الليلة ٣:٣٧ص")),
              last ? h("button.btn.btn-sm", { type: "button", onclick: () => api.system.download(last.key).catch((x) => toast(errorText(x), { error: true })) }, icon("download"), "نزّلها") : null)),
          h("div.row", { style: { gap: "8px", flexWrap: "wrap" } },
            h("button.btn.btn-sm", { type: "button", "data-testid": "backup-now", onclick: async (e) => { e.currentTarget.disabled = true; try { await api.system.backupNow(); toast("أُخذت نسخة احتياطية الآن"); } catch (x) { toast(errorText(x), { error: true }); } paint(); } }, icon("database-plus"), "خذ نسخة الآن"),
            h("span.muted.small", `نسخة تلقائية كل ليلة، ونحتفظ بآخر ٣٠ يوماً.`)));
      } catch (x) { fill(box, h("p.err", errorText(x))); }
    };
    paint();
    return card("صحة النظام والنسخ الاحتياطية", "heart-rate-monitor", box);
  }

  function customers() {
    const k = ins.kpi, e = ins.engagement, f = ins.feedback ?? { positive: 0, negative: 0, reasons: [] };
    return [
      h("div.adm-kpis",
        kpi("زبائن معروفون", num(k.customers_known), { ic: "address-book", sub: "أعطوا رقمهم بموافقتهم" }),
        kpi("زبائن راجعون", pct(k.returning_pct), { ic: "repeat", sub: "زاروا مرتين أو أكثر", tone: (k.returning_pct ?? 0) < 25 ? "warn" : null }),
        kpi("فعّلوا التنبيه", pct(k.push_pct), { ic: "bell-ringing", sub: "من الزبائن عن بعد" }),
        kpi("حجزوا من جوالهم", pct(k.remote_pct), { ic: "device-mobile", sub: "والباقي أضافهم الموظف" }),
        kpi("غياب بعد النداء", pct(k.no_show_pct), { ic: "user-x", tone: (k.no_show_pct ?? 0) > 10 ? "warn" : null, sub: "من الزبائن اللي انتادوا" }),
        kpi("طلبات «أبيها»", num(e.upsell_interests), { ic: "hand-finger", sub: "خدمات إضافية طُلبت وهم ينتظرون" }),
        kpi("تحدّيات بدأت", num(e.quests_started), { ic: "flag-3", sub: `${num(e.quests_completed)} اكتملت · ${num(e.quests_redeemed)} استُلمت` }),
        kpi("عروض استُخدمت", num(e.offer_redemptions), { ic: "discount", sub: `${num(e.quiet_watches)} ينتظرون «نبّهني لما تهدأ»` })),
      h("div.adm-2",
        card("رحلة الزبون", "route", hbars([
          { l: "أخذوا رقم", v: k.tickets }, { l: "خُدموا", v: k.served },
          { l: "بدأوا تحدّياً", v: e.quests_started }, { l: "طلبوا «أبيها»", v: e.upsell_interests }, { l: "استخدموا عرضاً", v: e.offer_redemptions }],
          { label: (r) => r.l, value: (r) => r.v })),
        card("أسباب عدم الرضا", "mood-sad", f.negative ? hbars(f.reasons, { label: (r) => REASON_AR[r.reason] ?? r.reason, value: (r) => r.count }) : h("p.muted", "ما فيه تقييمات سلبية في هذه الفترة 👏"),
          h("p.muted.small", `${num(f.positive)} إيجابي · ${num(f.negative)} سلبي`))),
      h("div.banner", icon("shield-check"), h("span", "الخصوصية: لا نعرض أرقام جوالات الزبائن هنا. التحليل مجمّع فقط، ورقم الجوال يُحفظ لمن وافق، وتمسحه الصيانة الدورية.")),
    ];
  }

  // ---------- marketing tips from the numbers ----------
  function tips() {
    const k = ins.kpi, e = ins.engagement, out = [];
    const add = (level, ic, title, text, action) => out.push({ level, ic, title, text, action });
    const peakHour = ins.hourly.indexOf(Math.max(...ins.hourly));
    const topCat = ins.categories[0];
    if (k.trials_ending_7d) add(1, "hourglass", `${num(k.trials_ending_7d)} تجارب تنتهي خلال أسبوع`, "اتصل بأصحابها اليوم: اعرض خصم أول شهر أو شهرين بسعر واحد للدفع السنوي. المحل اللي استخدم النظام أكثر من ٢٠ تذكرة احتمال اشتراكه أعلى.", "shops");
    if (ins.at_risk.length) add(1, "alert-triangle", `${num(ins.at_risk.length)} محلات انخفض استخدامها`, "غالباً الموظف رجع للطريقة القديمة. زيارة أو مكالمة تدريب ١٠ دقائق، وتذكير بطباعة الملصق عند الباب، تنقذ الاشتراك.", "shops");
    if (topCat && topCat.tickets) add(2, "target-arrow", `ركّز حملتك على ${CAT_AR[topCat.category] ?? topCat.category}`, `هو القطاع الأنشط (${num(topCat.tickets)} تذكرة). استخدم قصص نجاحه في إعلاناتك واستهدف محلات نفس القطاع في الأحياء القريبة.`);
    if (ins.hourly[peakHour]) add(2, "speakerphone", `انشر إعلاناتك قبل ${hourLabel(peakHour)}`, "هذا وقت الزحمة الأعلى، وأصحاب المحلات يحسّون بالمشكلة فيه أكثر شي. إعلان قبله بساعة أو ساعتين يوصل في اللحظة الصح.");
    if ((k.returning_pct ?? 100) < 30) add(2, "repeat", "نسبة الزبائن الراجعين منخفضة", `${pct(k.returning_pct)} فقط زاروا أكثر من مرة. شجّع المحلات على تفعيل «تحدّياتي» (ثلاث زيارات والرابعة علينا)، فهي تجيب زيارات متكررة يمكن قياسها.`);
    if ((k.push_pct ?? 100) < 50) add(3, "bell-ringing", "زبائن كثير ما فعّلوا التنبيه", "اقترح على المحلات جملة يقولها الموظف: «فعّل التنبيه ونبلّغك قبل دورك». التنبيه يقلل الغياب ويرفع الرضا.");
    if ((k.no_show_pct ?? 0) > 8) add(2, "user-x", "الغياب بعد النداء مرتفع", "تأكد أن المحلات تستخدم «ارجع الآن» وزر «ما حضر» بدل الإلغاء، حتى ما يضيع دور الزبون من أول مرة.");
    const basic = ins.plans.find((p) => p.plan === "basic");
    if (basic && basic.count >= 1) add(2, "trending-up", `${num(basic.count)} محل على الباقة الأساسية`, `اعرض عليهم ترقية «النمو»: «أبيها» وحده جاب ${num(e.upsell_interests)} طلب إضافي على المنصة في هذه الفترة. ابدأ بالمحلات الأنشط.`);
    const reason = ins.feedback?.reasons?.[0];
    if (reason) add(3, "mood-sad", `أكثر سبب للتقييم السلبي: ${REASON_AR[reason.reason] ?? reason.reason}`, reason.reason === "long_wait"
      ? "انصح المحلات بتفعيل «تحدّي العصر الهادئ» لتوزيع الزحمة، وإضافة موظف وقت الذروة."
      : "شارك المحلات المعنية بالملاحظة في ملخص المساء، واقترح عرضاً لتعويض الزبائن غير الراضين.");
    if (!e.quests_started) add(3, "flag-3", "التحدّيات غير مستخدمة", "أنشئ للمحلات تحدّياً جاهزاً من الاقتراحات الذكية في لوحتهم. هي أسرع طريق لإثبات قيمة النظام.");
    if (!out.length) add(3, "circle-check", "كل شي يمشي تمام", "استمر في متابعة المؤشرات أسبوعياً، وركّز على جلب محلات جديدة.");
    return out.sort((a, b) => a.level - b.level);
  }

  function tipsAndReports() {
    const LV = { 1: ["عاجل", "danger"], 2: ["مهم", "warn"], 3: ["فرصة", ""] };
    return [
      card("نصائح تسويقية من أرقامك", "bulb", h("div.tips", { "data-testid": "admin-tips" }, tips().map((t) => h(`article.tip.lv${t.level}`,
        h("div.tip-h", icon(t.ic), h("b", t.title), h(`span.badge${LV[t.level][1] ? "." + LV[t.level][1] : ""}`, LV[t.level][0])),
        h("p", t.text), t.action ? h("button.btn.btn-sm", { type: "button", onclick: () => { tab = t.action; draw(); } }, "افتح القائمة") : null)))),
      card("التقارير", "file-analytics",
        h("p.muted.small", "صدّر الأرقام لملف Excel، أو اطبع تقريراً شهرياً لشركائك."),
        h("div.grid2",
          h("button.btn", { type: "button", "data-testid": "export-shops", onclick: exportShops }, icon("table-export"), "المحلات (Excel)"),
          h("button.btn", { type: "button", onclick: exportDaily }, icon("chart-histogram"), "الأرقام اليومية (Excel)"),
          h("button.btn", { type: "button", onclick: exportTips }, icon("bulb"), "النصائح (نص)"),
          h("button.btn", { type: "button", onclick: () => window.print() }, icon("printer"), "اطبع التقرير"))),
    ];
  }

  // ---------- shops ----------
  function riskOf(b) {
    if (ins.at_risk.some((r) => r.id === b.id)) return "risk";
    return { trial: "trial", active: "paid", inactive: "off" }[b.status] ?? (b.is_active ? "paid" : "off");
  }
  function shops() {
    const FILTERS = [["all", "الكل"], ["paid", "مدفوع"], ["trial", "تجربة"], ["risk", "معرّض للانسحاب"], ["off", "موقوف"]];
    const visible = list.filter((b) => (includeDemo || !b.is_demo) && (!query || `${b.name} ${b.owner_email ?? ""}`.toLowerCase().includes(query.toLowerCase())));
    const count = (k) => k === "all" ? visible.length : visible.filter((b) => riskOf(b) === k).length;
    const rows = visible.filter((b) => filter === "all" || riskOf(b) === filter);
    const open = (id) => { const b = list.find((x) => x.id === id); if (b) edit(b); else toast("هذا المحل غير موجود في القائمة. فعّل «تضمين المحلات التجريبية» إذا كان تجريبياً.", { error: true }); };
    const tableBody = h("tbody");
    const paint = () => fill(tableBody, ...rows.map((b) => h("tr",
      h("td", h("div.title", b.name), h("div.muted.small", b.owner_email ?? "")),
      h("td", PLAN_AR[b.plan], riskOf(b) === "trial" ? h("div.badge.warn", "تجربة") : riskOf(b) === "risk" ? h("div.badge.danger", "انخفض الاستخدام") : null),
      h("td.num", b.plan_until ? date(b.plan_until) : b.trial_until ? date(b.trial_until) : "—"),
      h("td", h(`span.badge${b.status === "inactive" ? ".danger" : b.status === "trial" ? ".warn" : ""}`, STATUS_AR[b.status] ?? (b.is_active ? "نشط" : "غير نشط"))),
      h("td.num", num(b.usage.tickets_30d)),
      h("td", h("div.row", { style: { gap: "6px", flexWrap: "nowrap" } },
        h("button.btn.btn-sm", { type: "button", onclick: () => edit(b) }, "إدارة"),
        b.branches?.[0]?.public_id ? h("a.btn.btn-sm.btn-ghost", { href: `./poster/${b.branches[0].public_id}`, target: "_blank", rel: "noopener", "data-testid": "shop-qr", title: "ملصقات QR للطباعة" }, icon("qrcode"), "QR") : null)))));
    paint();
    if (!rows.length) fill(tableBody, h("tr", h("td", { colspan: 6 }, h("div.empty-row", { "data-testid": "shops-empty" },
      h("span", visible.length ? `ما فيه محلات في «${FILTERS.find(([k2]) => k2 === filter)[1]}». عندك ${num(visible.length)} محل في الكل.` : query ? "ما فيه محل بهذا الاسم أو البريد." : "ما فيه محلات بعد. اضغط «إضافة عميل»."),
      visible.length ? h("button.btn.btn-sm", { type: "button", "data-testid": "show-all", onclick: () => { filter = "all"; draw(); } }, "اعرض الكل") : null))));
    const lists = [];
    if (ins.trials_ending.length) lists.push(card("تجارب على وشك الانتهاء", "hourglass", h("div.list", ins.trials_ending.map((t) => h("button.list-item.click", { type: "button", "data-testid": "trial-open", onclick: () => open(t.id), title: "افتح بيانات العميل" },
      h("div.grow", h("div.title", t.name), h("div.muted.small", `${t.owner_email ?? ""} · ${num(t.tickets)} تذكرة`)),
      h(`span.badge${t.days_left <= 2 ? ".danger" : ".warn"}`, t.days_left ? `باقي ${num(t.days_left)} يوم` : "تنتهي اليوم"),
      t.engaged ? h("span.badge", "مستخدم بقوة") : null, icon("chevron-left"))))));
    if (ins.at_risk.length) lists.push(card("معرّضون للانسحاب", "alert-triangle", h("div.list", ins.at_risk.map((r) => h("button.list-item.click", { type: "button", onclick: () => open(r.id), title: "افتح بيانات العميل" },
      h("div.grow", h("div.title", r.name), h("div.muted.small", r.owner_email ?? "")),
      h("span.badge.danger", r.reason === "idle" ? "ما استخدم النظام ٧ أيام" : `${num(r.last7)} تذكرة بدل ${num(r.prev7)}`), icon("chevron-left"))))));
    return [
      lists.length ? h("div.adm-2", ...lists) : null,
      card(`المحلات (${num(rows.length)})`, "building-store",
        h("div.row", { style: { gap: "8px", flexWrap: "wrap" } },
          h("button.btn.btn-primary", { type: "button", "data-testid": "add-client", onclick: create }, icon("user-plus"), "إضافة عميل"),
          h("label.field", { style: { flex: "1 1 220px", margin: 0 } }, h("span.sr", "بحث"), h("input", { type: "search", placeholder: "ابحث بالاسم أو البريد", value: query, "data-testid": "admin-search",
            oninput: (e) => { query = e.target.value; const pos = e.target.selectionStart; draw(); const inp = document.querySelector("[data-testid=admin-search]"); inp?.focus(); inp?.setSelectionRange(pos, pos); } })),
          h("button.btn.btn-sm", { type: "button", onclick: exportShops }, icon("table-export"), "Excel")),
        h("div.chips", FILTERS.map(([k2, l]) => h("button.chip", { type: "button", "aria-pressed": String(filter === k2), "data-filter": k2, onclick: () => { filter = k2; draw(); } }, `${l} (${num(count(k2))})`))),
        h("div.table-wrap", h("table.simple", { "data-testid": "admin-table" },
          h("thead", h("tr", ["المحل", "الباقة", "ينتهي", "نوع العميل", "تذاكر ٣٠ يوم", ""].map((x) => h("th", x)))), tableBody))),
    ];
  }

  /**
   * Subscription block: client type (trial / active / inactive) + start date + duration.
   * The end date is computed live as the admin types, with the same rule the server uses.
   */
  function subscriptionForm(b = {}) {
    let status = b.status ?? "trial";
    const startDefault = (b.plan_started_at ?? "").slice(0, 10) || riyadhToday();
    const start = h("input", { type: "date", value: startDefault, "data-testid": "sub-start" });
    const n = h("input", { type: "number", min: 1, max: 3650, value: status === "trial" ? 14 : 1, inputmode: "numeric", "data-testid": "sub-duration", style: { maxWidth: "7em" } });
    const unit = h("select", { "data-testid": "sub-unit" }, Object.entries(UNIT_AR).map(([k2, v]) => h("option", { value: k2, selected: k2 === (status === "trial" ? "day" : "month") }, v)));
    const endOut = h("output.sub-end", { "data-testid": "sub-end", "aria-live": "polite" });
    const datesBox = h("div.stack", { style: { gap: "10px" } },
      h("div.grid2", h("label.field", h("span", "تاريخ البداية"), start),
        h("div.field", h("span", "المدة"), h("div.row", { style: { gap: "8px", flexWrap: "nowrap" } }, n, unit))), endOut);
    const seg = h("div.seg.sub-type", { role: "group", "aria-label": "نوع العميل" }, Object.entries(STATUS_AR).map(([k2, v]) =>
      h("button", { type: "button", "data-status": k2, "aria-pressed": String(k2 === status), onclick: () => {
        status = k2;
        seg.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.status === k2)));
        if (k2 === "trial" && unit.value !== "day") { n.value = 14; unit.value = "day"; }
        if (k2 === "active" && unit.value === "day" && +n.value === 14) { n.value = 1; unit.value = "month"; }
        sync();
      } }, v)));
    function sync() {
      datesBox.hidden = status === "inactive";
      const dur = Math.floor(+n.value);
      if (!start.value || !(dur >= 1)) { endOut.textContent = "اكتب تاريخ البداية والمدة"; return; }
      const end = subscriptionEnd(new Date(start.value + "T00:00:00+03:00"), dur, unit.value);
      const left = Math.ceil((end - Date.now()) / 86400000);
      endOut.replaceChildren(icon("calendar-check"), ` ينتهي ${status === "trial" ? "التجريب" : "الاشتراك"}: `, h("b", end.toLocaleDateString("ar-SA-u-ca-gregory-nu-arab", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Riyadh" })),
        h("span.muted", left > 0 ? ` (باقي ${num(left)} يوم)` : " (منتهي بهذا التاريخ)"));
    }
    [start, n, unit].forEach((x) => x.addEventListener("input", sync));
    unit.addEventListener("change", sync);
    sync();
    return {
      el: h("div.sub-box", h("div.field", h("span", "نوع العميل"), seg), datesBox),
      value: () => status === "inactive" ? { status } : { status, start: start.value, duration: Math.floor(+n.value), unit: unit.value },
      valid: () => status === "inactive" || (start.value && Math.floor(+n.value) >= 1),
    };
  }
  const planSelect = (cur) => h("select", Object.entries(PLAN_AR).map(([k2, v]) => h("option", { value: k2, selected: k2 === cur }, v)));
  const catSelect = (cur) => h("select", Object.entries(CAT_AR).map(([k2, v]) => h("option", { value: k2, selected: k2 === cur }, v)));
  const fieldErr = (el, msg) => { el.hidden = false; el.textContent = msg; };

  async function create() {
    const name = h("input", { maxlength: 80, placeholder: "مثال: صالون الورد", "data-testid": "new-name" });
    const cat = catSelect("barber"), plan = planSelect("growth");
    const email = h("input", { type: "email", dir: "ltr", placeholder: "owner@example.com", "data-testid": "new-email" });
    const pass = h("input", { type: "text", dir: "ltr", minlength: 8, placeholder: "٨ أحرف على الأقل", "data-testid": "new-pass", autocomplete: "off" });
    const phone = h("input", { type: "tel", dir: "ltr", placeholder: "05xxxxxxxx" });
    const note = h("textarea", { rows: 2, maxlength: 500, placeholder: "ملاحظة داخلية (اختياري): مثلاً دفع نقداً، أو عرض خاص" });
    const sub = subscriptionForm({ status: "trial" });
    const err = h("p.err", { hidden: true });
    await openSheet({ title: "إضافة عميل", body: [
      h("label.field", h("span", "اسم المحل"), name), h("div.grid2", h("label.field", h("span", "القطاع"), cat), h("label.field", h("span", "الباقة"), plan)),
      h("label.field", h("span", "بريد صاحب المحل"), email),
      h("label.field", h("span", "كلمة مرور مؤقتة"), pass, h("span.muted.small", "يدخل بها صاحب المحل أول مرة. إذا كان البريد مسجّلاً من قبل، اتركها فاضية.")),
      h("label.field", h("span", "جوال المحل (اختياري)"), phone),
      sub.el, h("label.field", h("span", "ملاحظة"), note), err],
      actions: [{ id: "create-client", label: "أضف العميل", primary: true, onClick: async (close) => {
        if (name.value.trim().length < 2) return fieldErr(err, "اكتب اسم المحل");
        if (!/^\S+@\S+\.\S+$/.test(email.value.trim())) return fieldErr(err, "اكتب بريداً صحيحاً لصاحب المحل");
        if (!sub.valid()) return fieldErr(err, "اكتب تاريخ البداية والمدة");
        try {
          const r = await api.admin("create_business", { business: { business_name: name.value.trim(), category: cat.value, plan: plan.value, owner_email: email.value.trim(),
            owner_password: pass.value || undefined, phone: phone.value || undefined, admin_note: note.value || undefined, ...sub.value() } });
          close();
          toast(r.owner_created ? "أُضيف العميل، وأُنشئ حساب صاحب المحل" : "أُضيف المحل لحساب صاحبه الموجود");
          await reload();
        } catch (e) {
          fieldErr(err, e.code === "invalid_input" && e.extra?.field === "owner_password" ? "البريد جديد: اكتب كلمة مرور مؤقتة من ٨ أحرف على الأقل" : errorText(e));
        }
      } }, { label: "إلغاء", ghost: true }] });
  }

  async function edit(b) {
    const name = h("input", { maxlength: 80, value: b.name });
    const cat = catSelect(b.category), plan = planSelect(b.plan);
    const phone = h("input", { type: "tel", dir: "ltr", value: b.phone ?? "" });
    const note = h("textarea", { rows: 2, maxlength: 500 }, b.admin_note ?? "");
    const sub = subscriptionForm(b);
    const keep = h("label.check.small", h("input", { type: "checkbox", checked: true }), h("span", "أبقِ تواريخ الاشتراك كما هي (عدّل البيانات فقط)"));
    const keepBox = keep.querySelector("input");
    const current = b.status === "trial" ? `تجريبي حتى ${date(b.trial_until)}` : b.status === "active" ? (b.plan_until ? `نشط حتى ${date(b.plan_until)}` : "نشط بدون تاريخ انتهاء") : "غير نشط";
    const err = h("p.err", { hidden: true });
    sub.el.hidden = true;
    const tl = timelineBox({ api, businessId: b.id });
    keepBox.addEventListener("change", () => (sub.el.hidden = keepBox.checked));
    await openSheet({ title: b.name, body: [
      h("div.banner", icon("id-badge-2"), h("span", `${b.owner_email ?? "بدون بريد"} · الحالة الآن: ${current}`)),
      h("label.field", h("span", "اسم المحل"), name), h("div.grid2", h("label.field", h("span", "القطاع"), cat), h("label.field", h("span", "الباقة"), plan)),
      h("label.field", h("span", "جوال المحل"), phone),
      keep, sub.el, h("label.field", h("span", "ملاحظة داخلية"), note),
      h("div.list", b.branches.map((br) => h("div.list-item", h("span.grow", br.name), h("a.btn.btn-sm", { href: `./s/${br.public_id}`, target: "_blank", rel: "noopener" }, "الصفحة"),
        h("button.btn.btn-sm", { type: "button", onclick: () => view(br) }, "الأرقام")))),
      h("div.grid2",
        h("button.btn", { type: "button", "data-testid": "client-quote", onclick: () => toSales({ quote: { customer_name: b.name, email: b.owner_email ?? "", phone: b.phone ?? "", category: b.category, plan: b.plan } }) }, icon("file-dollar"), "عرض سعر"),
        h("button.btn", { type: "button", "data-testid": "client-invoice", onclick: () => toSales({ invoice: b.id }) }, icon("receipt"), "فاتورة")),
      h("button.btn.btn-block", { type: "button", "data-testid": "client-grant", onclick: async () => {
        const t = await api.admin("timeline", { business_id: b.id }).catch(() => ({ business: null }));
        grantSheet({ api, business: { ...(t.business ?? {}), id: b.id, name: b.name }, onDone: () => { tl.reload(); reload(); } });
      } }, icon("gift"), "عرض خاص: أشهر مجانية أو خصم", newBadge()),
      tl.el,
      err,
      h("button.btn.btn-danger.btn-block", { type: "button", "data-testid": "delete-client", onclick: () => remove(b) }, icon("trash"), "حذف العميل")],
      actions: [{ id: "save-client", label: "احفظ", primary: true, onClick: async (close) => {
        if (name.value.trim().length < 2) return fieldErr(err, "اكتب اسم المحل");
        if (!keepBox.checked && !sub.valid()) return fieldErr(err, "اكتب تاريخ البداية والمدة");
        try {
          await api.admin("update_business", { business_id: b.id, changes: { name: name.value.trim(), category: cat.value, plan: plan.value, phone: phone.value, admin_note: note.value, ...(keepBox.checked ? {} : sub.value()) } });
          close(); toast("تم الحفظ"); await reload();
        } catch (e) { fieldErr(err, errorText(e)); }
      } }, { label: "إغلاق", ghost: true }] });
  }

  /** «ما الجديد» buttons: "shops" or "follow:<section>". */
  function go(to) {
    const [t, sec] = to.split(":");
    if (sec) { followStart = { section: sec }; store.set("dawri.follow.section", sec); }
    tab = t; store.set("dawri.admin.tab", tab); draw();
  }
  function openClient(id) {
    const b = list.find((x) => x.id === id);
    if (b) edit(b); else toast("هذا المحل غير موجود في القائمة. فعّل «تضمين المحلات التجريبية» إذا كان تجريبياً.", { error: true });
  }

  function toSales(start) {
    document.querySelector(".sheet-backdrop")?.click();
    salesStart = start; tab = "sales"; store.set("dawri.admin.tab", tab); draw();
  }

  async function remove(b) {
    document.querySelector(".sheet-backdrop")?.click();
    const typed = h("input", { placeholder: b.name, "data-testid": "confirm-name" });
    const withOwner = h("input", { type: "checkbox" });
    const err = h("p.err", { hidden: true });
    await openSheet({ title: "حذف العميل نهائياً", body: [
      h("div.banner.warn", icon("alert-triangle"), h("span", `سيُحذف «${b.name}» بكل فروعه وطابوره وسجلاته وإعداداته، ولا يمكن التراجع.`)),
      h("label.field", h("span", "للتأكيد اكتب اسم المحل"), typed),
      h("label.check", withOwner, h("span", `احذف حساب صاحب المحل أيضاً (${b.owner_email ?? "—"}) إذا ما عنده محلات أخرى`)), err],
      actions: [{ id: "confirm-delete", label: "احذف نهائياً", danger: true, onClick: async (close) => {
        if (typed.value.trim() !== b.name.trim()) return fieldErr(err, "الاسم غير مطابق");
        try {
          const r = await api.admin("delete_business", { business_id: b.id, delete_owner: withOwner.checked });
          close(); toast(r.owner_deleted ? "حُذف العميل وحسابه" : "حُذف العميل"); await reload();
        } catch (e) { fieldErr(err, errorText(e)); }
      } }, { label: "تراجع", ghost: true }] });
  }

  async function view(br) {
    const d = await api.admin("branch_dashboard", { branch_id: br.id, range: "7d" });
    openSheet({ title: `${br.name} · ٧ أيام`, body: [h("div.grid2",
      ...[["خدمت", d.served], ["انضموا", d.joined], ["متوسط الانتظار", d.avg_wait_min != null ? `${num(d.avg_wait_min)} د` : "—"], ["راضون", d.satisfaction_pct != null ? `${num(d.satisfaction_pct)}٪` : "—"]]
        .map(([l, v]) => h("div.stat", h("span.label", l), h("span.value", typeof v === "number" ? num(v) : v))))], actions: [{ label: "إغلاق", primary: true }] });
  }

  // ---------- exports (CSV with BOM so Excel shows Arabic correctly) ----------
  function download(name, rows) {
    const csv = "﻿" + rows.map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const a = h("a", { href: URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })), download: name });
    document.body.append(a); a.click(); a.remove();
    toast("نزل الملف");
  }
  const stamp = () => new Date().toISOString().slice(0, 10);
  function exportShops() {
    download(`dawri-shops-${stamp()}.csv`, [["المحل", "البريد", "القطاع", "الباقة", "الحالة", "الاشتراك حتى", "التجربة حتى", "تذاكر 30 يوم", "أجهزة", "الفروع", "تجريبي"],
      ...list.map((b) => [b.name, b.owner_email, CAT_AR[b.category] ?? b.category, PLAN_AR[b.plan], b.is_active ? "نشط" : "موقوف", b.plan_until?.slice(0, 10), b.trial_until?.slice(0, 10),
        b.usage.tickets_30d, b.usage.devices, b.branches.map((x) => x.name).join(" | "), b.is_demo ? "نعم" : "لا"])]);
  }
  function exportDaily() {
    download(`dawri-daily-${stamp()}.csv`, [["اليوم", "التذاكر", "خُدم"], ...ins.daily.map((d) => [d.day, d.tickets, d.served])]);
  }
  async function exportTips() {
    const text = tips().map((t, i) => `${i + 1}. ${t.title}\n${t.text}`).join("\n\n");
    try { await navigator.clipboard.writeText(text); toast("نسخنا النصائح، الصقها في واتساب أو بريد"); } catch { download(`dawri-tips-${stamp()}.txt`, [[text]]); }
  }

  draw();
}
