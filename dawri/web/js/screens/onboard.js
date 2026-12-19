// Self-setup wizard /start: one question per screen, ~10 minutes, ends with shop link, poster and staff pairing QR.
import { h, icon, store, fill, setSector } from "../ui/dom.js";
import { num, errorText, WEEKDAYS } from "../i18n.js";
import { toast } from "../ui/toast.js";
import { QR } from "../ui/qr.js";
import { requireSession } from "./auth.js";
import { contractBanner } from "../billing/owner-docs.js";

const ACTIVITIES = [
  ["cafe", "مقهى", "coffee", "receipt"], ["restaurant", "مطعم", "burger", "receipt"],
  ["nursery", "روضة وحضانة", "mood-kid", "remote"], ["kids_sports", "أكاديمية رياضية", "ball-football", "remote"],
  ["barber", "حلاق", "scissors", "remote"], ["salon", "صالون نسائي", "brush", "remote"],
];
const SUGGESTED = {
  barber: [["حلاقة شعر", 20], ["حلاقة ذقن", 10], ["شعر وذقن", 30]], salon: [["قص شعر", 30], ["صبغة", 60], ["سشوار", 25]],
  cafe: [["طلبات المقهى", 7]], restaurant: [["الطلبات", 10]],
  nursery: [["استلام الأطفال", 5]], kids_sports: [["استلام اللاعبين", 5]],
};
// Wording per activity, so a nursery never reads «محلك جاهز».
// place: «اسم المحل»… · ready: the finish title · cheer: the hand-written line · staff: who pairs and what opens.
const COPY = {
  cafe: { place: "المقهى", example: "مثلاً: مقهى الركن", build: "جهّز مقهاي", ready: "مقهاك جاهز على جاي", cheer: "مبروك، أول طلب على الطريق", page: "رابط صفحة المقهى", poster: "ملصق QR للكاونتر",
    staffTitle: "اربط جهاز الباريستا", staffLead: "امسح هذا الرمز من جوال الباريستا أو جهاز الكاونتر، ويفتح شاشة الطلبات: يكتب رقم الطلب ويضغط «جاهز». يظهر مرة وحدة.",
    lead: "الزبون يدفع ويكتب رقم طلبه من الفاتورة، والباريستا يضغط «جاهز» فيرن جواله. اكتب نوع الطلبات ومتوسط دقائق التجهيز.", dash: "ادخل لوحة المقهى" },
  restaurant: { place: "المطعم", example: "مثلاً: مطعم الديرة", build: "جهّز مطعمي", ready: "مطعمك جاهز على جاي", cheer: "مبروك، أول طلب على الطريق", page: "رابط صفحة المطعم", poster: "ملصق QR للكاونتر",
    staffTitle: "اربط جهاز المطبخ أو الكاونتر", staffLead: "امسح هذا الرمز من جهاز المطبخ أو الكاونتر، ويفتح شاشة الطلبات: يكتب رقم الطلب ويضغط «جاهز». يظهر مرة وحدة.",
    lead: "الزبون يدفع ويكتب رقم طلبه من الفاتورة، والمطبخ يضغط «جاهز» فيرن جواله. اكتب نوع الطلبات ومتوسط دقائق التجهيز.", dash: "ادخل لوحة المطعم" },
  nursery: { place: "الروضة", example: "مثلاً: روضة البراعم", build: "جهّز روضتي", ready: "روضتك جاهزة على جاي", cheer: "مبروك، بوابتك صارت أأمن", page: "رابط صفحة الروضة", poster: "ملصق QR لأولياء الأمور",
    staffTitle: "اربط جهاز البوابة", staffLead: "امسح هذا الرمز من جوال المعلمة أو موظف البوابة، ويفتح شاشة البوابة: الحضور بلمسة، ومن في الطريق، والتسليم برمز اليوم. يظهر مرة وحدة.",
    lead: "استلام آمن: وليّ الأمر يضغط «أنا في الطريق»، والطفل يُسلَّم لشخص مصرّح له وبرمز اليوم. اكتب اسم الاستلام ومتوسط دقائق تجهيز الطفل.", dash: "ادخل لوحة الروضة وأضف العائلات" },
  kids_sports: { place: "الأكاديمية", example: "مثلاً: أكاديمية النجوم", build: "جهّز أكاديميتي", ready: "أكاديميتك جاهزة على جاي", cheer: "مبروك، التمرين ينتهي بتسليم مرتّب", page: "رابط صفحة الأكاديمية", poster: "ملصق QR لأولياء الأمور",
    staffTitle: "اربط جوال المدرب أو موظف البوابة", staffLead: "امسح هذا الرمز من جوال المدرب أو موظف البوابة، ويفتح شاشة البوابة: الحضور بلمسة، ومن في الطريق، والتسليم برمز اليوم. يظهر مرة وحدة.",
    lead: "استلام آمن: وليّ الأمر يضغط «أنا في الطريق» قبل نهاية التمرين، واللاعب يُسلَّم لشخص مصرّح له وبرمز اليوم. اكتب اسم الاستلام ومتوسط دقائق تجهيز اللاعب.", dash: "ادخل لوحة الأكاديمية وأضف العائلات" },
  barber: { place: "المحل", example: "مثلاً: حلاق الأصيل", build: "جهّز محلي", ready: "محلك جاهز على جاي", cheer: "مبروك، أول زبون على الطريق", page: "رابط صفحة المحل", poster: "ملصق QR",
    staffTitle: "اربط جوال الحلاق", staffLead: "امسح هذا الرمز من جوال الحلاق، ويفتح شاشة النداء مباشرة: «التالي» بلمسة. يظهر مرة وحدة.",
    lead: "الزبون ياخذ دوره من برّا ويجيه تنبيه قبل دوره. اكتب كل خدمة ومتوسط دقائقها.", dash: "ادخل لوحة المحل" },
  salon: { place: "الصالون", example: "مثلاً: صالون لمسة", build: "جهّز صالوني", ready: "صالونك جاهز على جاي", cheer: "مبروك، أول عميلة على الطريق", page: "رابط صفحة الصالون", poster: "ملصق QR",
    staffTitle: "اربط جوال الاستقبال أو المختصة", staffLead: "امسح هذا الرمز من جوال الاستقبال أو المختصة، ويفتح شاشة النداء مباشرة. يظهر مرة وحدة.",
    lead: "العميلة تاخذ دورها من بيتها، وتجي لما يقرب دورها. اكتب كل خدمة ومتوسط دقائقها.", dash: "ادخل لوحة الصالون" },
};
const copyOf = (cat) => COPY[cat] ?? COPY.barber;
const KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const LANGS = [["ar", "العربية"], ["en", "English"], ["ur", "اردو"], ["bn", "বাংলা"], ["fil", "Filipino"]];

export async function render(ctx) {
  const { api, shell } = ctx;
  await requireSession(ctx, { title: "ركّب جاي لمحلك", lead: "أنشئ حساباً بالبريد، وخلال ١٠ دقائق يكون عندك ملصق QR جاهز. تجربة مجانية ١٤ يوم.", signupFirst: true, redirect: "/start" });
  shell.setTitle("تهيئة المحل");
  const data = store.get("dawri.onboard.draft") ?? { category: null, business_name: "", district: "", services: [], open: "09:00", close: "23:00", days: [0, 1, 2, 3, 4, 6], staff_language: "ar" };
  const save = () => store.set("dawri.onboard.draft", data);
  const fromQuote = new URLSearchParams(location.search).get("quote");
  if (fromQuote && /^[0-9a-f]{36}$/.test(fromQuote)) store.set("dawri.quote", fromQuote);
  // Sector landing pages link here with ?category=<key> so the first step comes pre-picked.
  const fromSector = new URLSearchParams(location.search).get("category");
  if (fromSector && !data.category && ACTIVITIES.some((a) => a[0] === fromSector)) data.category = fromSector;
  setSector(data.category);
  let step = 0;
  const steps = [activity, name, services, hours, language, finish];

  function frame(title, lead, body, { next = "التالي", onNext, back = true } = {}) {
    const err = h("p.err", { hidden: true, role: "alert" });
    fill(shell.content, 
      h("div.dots", { "aria-label": `الخطوة ${step + 1} من ${steps.length - 1}` }, steps.slice(0, -1).map((_, i) => h(`span${i === step ? ".on" : ""}`))),
      h("section.card", h("h2", title), lead ? h("p.muted", lead) : null, body, err),
      h("div.grid2",
        back && step > 0 ? h("button.btn", { type: "button", onclick: () => { step--; steps[step](); } }, "رجوع") : h("span"),
        h("button.btn.btn-primary", { type: "button", "data-testid": "wizard-next", onclick: async () => {
          const problem = await onNext?.();
          if (problem) { err.hidden = false; err.textContent = problem; return; }
          save(); step++; steps[step]();
        } }, next)));
  }

  function activity() {
    const grid = h("div.grid2", ACTIVITIES.map(([k, label, ic]) => h("button.chip", { type: "button", "aria-pressed": String(data.category === k), "data-category": k, style: { minHeight: "64px", borderRadius: "16px", display: "flex", gap: "8px", justifyContent: "center", alignItems: "center" },
      onclick: (e) => { data.category = k; setSector(k); grid.querySelectorAll(".chip").forEach((c) => c.setAttribute("aria-pressed", String(c === e.currentTarget))); } }, icon(ic), label)));
    frame("وش نوع نشاطك؟", "نختار لك وضع العمل المناسب، وتقدر تغيّره بعدين.", grid, { onNext: () => (data.category ? null : "اختر نوع النشاط") });
  }

  function name() {
    const c = copyOf(data.category);
    const n = h("input", { id: "ob-name", maxlength: 80, value: data.business_name, placeholder: c.example });
    const d = h("input", { id: "ob-district", maxlength: 100, value: data.district, placeholder: "مثلاً: حي الملقا، الرياض" });
    frame(`اسم ${c.place} والحي`, null, h("div.stack", h("label.field", h("span", `اسم ${c.place}`), n), h("label.field", h("span", "الحي والمدينة"), d)),
      { onNext: () => { data.business_name = n.value.trim(); data.district = d.value.trim(); return data.business_name.length < 2 ? `اكتب اسم ${c.place}` : null; } });
  }

  function services() {
    const mode = ACTIVITIES.find((a) => a[0] === data.category)?.[3] ?? "remote";
    if (!data.services.length || data.services[0].mode !== mode) data.services = (SUGGESTED[data.category] ?? SUGGESTED.barber).map(([n, m]) => ({ name: n, avg_minutes: m, mode }));
    const list = h("div.stack");
    const draw = () => fill(list, ...data.services.map((s, i) => h("div.row", { style: { flexWrap: "nowrap" } },
      h("label.field", { style: { flex: 2 } }, h("span.sr", "اسم الخدمة"), h("input", { value: s.name, maxlength: 60, oninput: (e) => (s.name = e.target.value) })),
      h("label.field", { style: { flex: 1 } }, h("span.sr", "الدقائق"), h("input", { type: "number", min: 1, max: 600, value: s.avg_minutes, oninput: (e) => (s.avg_minutes = +e.target.value) })),
      h("button.icon-btn", { type: "button", "aria-label": "حذف", onclick: () => { data.services.splice(i, 1); draw(); } }, icon("trash")))));
    draw();
    frame("الخدمات", copyOf(data.category).lead,
      h("div.stack", h("div.row.muted.small", h("span", { style: { flex: 2 } }, "الخدمة"), h("span", { style: { flex: 1 } }, "دقائق"), h("span", { style: { width: "48px" } })), list,
        h("button.btn", { type: "button", onclick: () => { data.services.push({ name: "", avg_minutes: 15, mode }); draw(); } }, icon("plus"), "خدمة أخرى")),
      { onNext: () => { data.services = data.services.filter((s) => s.name.trim()); return data.services.length ? null : "أضف خدمة واحدة على الأقل"; } });
  }

  function hours() {
    const o = h("input", { id: "ob-open", type: "time", value: data.open }), c = h("input", { id: "ob-close", type: "time", value: data.close });
    const days = new Set(data.days);
    const chips = h("div.chips", WEEKDAYS.ar.map((n, i) => h("button.chip", { type: "button", "aria-pressed": String(days.has(i)), onclick: (e) => { days.has(i) ? days.delete(i) : days.add(i); e.currentTarget.setAttribute("aria-pressed", String(days.has(i))); } }, n)));
    frame("الدوام", "إذا يقفل بعد منتصف الليل اكتب وقت الإغلاق عادي (مثلاً ٠١:٠٠).", h("div.stack", h("div.field", h("span", "أيام العمل"), chips), h("div.grid2", h("label.field", h("span", "يفتح"), o), h("label.field", h("span", "يقفل"), c))),
      { onNext: () => { data.open = o.value; data.close = c.value; data.days = [...days]; return days.size ? null : "اختر يوماً واحداً على الأقل"; } });
  }

  function language() {
    const chips = h("div.chips", LANGS.map(([k, v]) => h("button.chip", { type: "button", "aria-pressed": String(data.staff_language === k), onclick: (e) => { data.staff_language = k; chips.querySelectorAll(".chip").forEach((x) => x.setAttribute("aria-pressed", String(x === e.currentTarget))); } }, v)));
    frame("لغة شاشة الموظف", "الموظف يشوف الشاشة بلغته، والزبون يشوف العربية.", chips, { next: copyOf(data.category).build, onNext: async () => {
      try {
        const r = await api.onboard({ business_name: data.business_name, category: data.category, district: data.district, staff_language: data.staff_language,
          services: data.services.map((s) => ({ name: s.name.trim(), mode: s.mode, avg_minutes: s.avg_minutes || 15 })),
          hours: Object.fromEntries(KEYS.map((k, i) => [k, data.days.includes(i) ? [[data.open, data.close]] : []])) });
        data.result = r;
        return null;
      } catch (e) { return errorText(e); }
    } });
  }

  async function finish() {
    const r = data.result, c = copyOf(data.category);
    store.del("dawri.onboard.draft");
    const qt = store.get("dawri.quote");
    if (qt) { try { await api.owner("quote_link", { token: qt }); } catch { /* the quote may be linked already */ } store.del("dawri.quote"); }
    const billing = await api.owner("billing").catch(() => null);
    store.set("dawri.owner.branch", r.branch_id);
    toast("جاهز!");
    fill(shell.content, 
      h("section.card.center", { style: { justifyItems: "center" }, "data-testid": "onboard-done" }, icon("circle-check"), h("h2", c.ready),
        h("p.badge.warn", `تجربة مجانية ${num(14)} يوم`), h("p.hand", c.cheer)),
      contractBanner(api, billing, () => { document.querySelector("[data-testid=contract-banner]")?.remove(); }),
      h("section.card", h("div.card-head", icon("link"), h("h3", c.page)), h("p.small", { dir: "ltr", style: { wordBreak: "break-all" } }, r.shop_url),
        h("div.grid2", h("a.btn", { href: `./s/${r.public_id}` }, "افتح الصفحة"), h("a.btn", { href: "./owner/poster" }, icon("printer"), c.poster))),
      h("section.card", h("div.card-head", icon("device-mobile"), h("h3", c.staffTitle)), h("p.muted.small", c.staffLead),
        QR(r.pairing_url, { label: "رابط ربط الموظف" }), h("p.small", { dir: "ltr", style: { wordBreak: "break-all" } }, r.pairing_url)),
      h("a.btn.btn-primary.btn-block", { href: "./owner", "data-testid": "onboard-dashboard" }, c.dash));
  }

  steps[0]();
}
