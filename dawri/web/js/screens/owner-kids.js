// Owner pages of «استلام آمن» (nurseries and kids' academies): today's board, the families with their private links, and the log.
import { h, icon, fill, card } from "../ui/dom.js";
import { num, errorText } from "../i18n.js";
import { openSheet, confirmSheet } from "../ui/sheet.js";
import { toast } from "../ui/toast.js";
import { QR } from "../ui/qr.js";
import { RELATIONS, avatar, sticker, minutesLeft, etaText, logList } from "../pickup/ui.js";

export const KIDS_TABS = [
  { key: "home", href: "./owner", icon: "home", label: "الرئيسية" },
  { key: "kids", href: "./owner/kids", icon: "mood-kid", label: "الأطفال" },
  { key: "settings", href: "./owner/settings", icon: "settings", label: "الإعدادات" },
];

export async function renderKids(ctx, { api, br, bz, root, tab }) {
  const place = bz.category === "kids_sports" ? "الأكاديمية" : "الروضة";
  const draw = tab === "kids" ? families : home;
  await draw();
  const unsub = api.subscribe(br.public_id, () => draw().catch(() => {}), 10000);
  ctx.onCleanup(unsub);

  // ---------------- الرئيسية: today ----------------
  async function home() {
    const [k, lg] = await Promise.all([api.owner("kids", { branch_id: br.id }), api.owner("pickup_log", { branch_id: br.id })]);
    const c = k.counts, open = k.families.filter((f) => f.request);
    fill(root, h("div.kd",
      h("section.kd-hero", h("span.kd-cloud"), h("span.kd-shop", icon(bz.category === "kids_sports" ? "ball-football" : "school"), "استلام آمن"),
        h("h2", bz.name), h("p", c.total ? `${num(c.present)} حاضر من ${num(c.total)} اليوم.` : "ابدأ بإضافة العائلات، وكل عائلة يوصلها رابطها الخاص.")),
      h("div.kd-counts",
        h("div.kd-count.c2", h("b", num(c.present)), h("span", "حاضر")),
        h("div.kd-count.c0", h("b", num(c.waiting)), h("span", "أهل في الطريق")),
        h("div.kd-count.c4", h("b", num(c.picked_up)), h("span", "تم الاستلام")),
        h("div.kd-count.c1", h("b", num(c.expected + c.absent)), h("span", "لم يصل أو غائب"))),
      !c.total ? howItWorks() : null,
      open.length ? h("section.kd-card", h("h3", icon("car"), "في الطريق الحين"),
        h("div", open.map((f) => h("div.kd-who", h("span.kd-dot", icon(f.request.arrived_at ? "hand-stop" : "car")),
          h("div.grow", h("b", f.label), h("span.muted.small", f.request.guardian_name)),
          h("span.small", { style: { fontWeight: 700 } }, f.request.arrived_at ? "عند البوابة" : f.request.ready_at ? "جاهز" : etaText(minutesLeft(f.request.eta_at))))))) : null,
      h("section.kd-card", h("h3", icon("notebook"), "سجل اليوم"), h("p.muted.small", "كل حضور وتسليم ورمز خاطئ مسجّل بالوقت والجهاز. السجل لا يُعدّل."),
        logList(lg.events.slice(0, 40), { family: true })),
      h("a.btn.btn-block", { href: "./owner/kids" }, icon("users"), " العائلات والروابط"),
      h("p.kd-note", icon("device-tablet"), `شاشة البوابة: اربط جهاز ${place} من «الإعدادات ← الأجهزة»، وتفتح على الحضور والتسليم مباشرة.`)));
  }

  function howItWorks() {
    return h("div.kd-steps3",
      h("div.c0", icon("pencil"), h("b", "الصباح"), h("span", "المعلمة تسجّل الحضور بلمسة، ويوصل الأهل تنبيه.")),
      h("div.c1", icon("car"), h("b", "أنا في الطريق"), h("span", "ولي الأمر يضغط قبل ما يتحرك، و" + place + " تجهّز الطفل.")),
      h("div.c2", icon("shield-check"), h("b", "التسليم برمز"), h("span", "لا تسليم إلا لشخص في القائمة ومعه رمز اليوم.")));
  }

  // ---------------- الأطفال: families ----------------
  async function families() {
    const k = await api.owner("kids", { branch_id: br.id });
    fill(root, h("div.kd",
      h("div.row", { style: { justifyContent: "space-between", alignItems: "center" } },
        h("h2", { style: { margin: 0 } }, `العائلات (${num(k.families.length)})`),
        h("button.btn.btn-primary", { type: "button", "data-action": "add-family", onclick: () => edit(null, k.groups) }, icon("plus"), " أضف عائلة")),
      k.families.length ? null : howItWorks(),
      ...k.families.map((f) => h("article.kd-famrow", { "data-family": f.id },
        h("div.kd-fam-top", h("div.grow", h("b", f.label), h("span.muted.small", f.guardians.map((g) => `${g.name} (${g.relation_ar})`).join("، "))),
          h("button.icon-btn", { type: "button", "aria-label": `تعديل ${f.label}`, "data-action": "edit", onclick: () => edit(f, k.groups) }, icon("pencil"))),
        h("div.kd-kidchips", f.kids.map((x) => h("span.kd-kidchip", avatar(x), x.first_name, x.group_name ? h("span.muted.small", ` · ${x.group_name}`) : null, " ", sticker(x.status)))),
        h("div.row", { style: { gap: "8px" } },
          h("button.btn", { type: "button", "data-action": "link", style: { flex: 1 }, onclick: () => newLink(f) }, icon("link"), " رابط العائلة"),
          h("button.btn.btn-ghost", { type: "button", "data-action": "delete", onclick: () => remove(f) }, icon("trash"), " حذف")))),
      card("الخصوصية", "shield-lock", h("p.small.muted", "نحفظ الاسم الأول للطفل ومجموعته فقط. لا صور ولا هوية ولا جوال. السجل يُحذف تلقائياً بعد سنة."))));
  }

  async function edit(f, groups = []) {
    const d = f ? { id: f.id, label: f.label, kids: f.kids.map((x) => ({ id: x.id, first_name: x.first_name, group_name: x.group_name ?? "" })),
      guardians: f.guardians.map((g) => ({ id: g.id, name: g.name, relation: g.relation })) }
      : { label: "", kids: [{ first_name: "", group_name: groups[0] ?? "" }], guardians: [{ name: "", relation: "mother" }] };
    const list = h("datalist", { id: "kd-groups" }, groups.map((g) => h("option", { value: g })));
    const kidsBox = h("div.stack"), gBox = h("div.stack");
    const drawKids = () => fill(kidsBox, d.kids.map((x, i) => h("div.kd-row-in",
      h("label.field", h("span.small", "الاسم الأول"), h("input", { value: x.first_name, maxlength: 30, "data-kid-name": i, oninput: (e) => (x.first_name = e.target.value) })),
      h("label.field", h("span.small", "المجموعة"), h("input", { value: x.group_name, maxlength: 30, list: "kd-groups", placeholder: "الفراشات", oninput: (e) => (x.group_name = e.target.value) })),
      d.kids.length > 1 ? h("button.icon-btn", { type: "button", "aria-label": "حذف الطفل", onclick: () => { d.kids.splice(i, 1); drawKids(); } }, icon("x")) : h("span"))),
      d.kids.length < 8 ? h("button.btn.btn-ghost", { type: "button", onclick: () => { d.kids.push({ first_name: "", group_name: d.kids.at(-1)?.group_name ?? "" }); drawKids(); } }, icon("plus"), " طفل آخر") : null);
    const drawG = () => fill(gBox, d.guardians.map((g, i) => h("div.kd-row-in",
      h("label.field", h("span.small", "الاسم"), h("input", { value: g.name, maxlength: 40, "data-guardian-name": i, placeholder: "أم سلمان", oninput: (e) => (g.name = e.target.value) })),
      h("label.field", h("span.small", "الصلة"), (() => { const s = h("select", { onchange: (e) => (g.relation = e.target.value) }, RELATIONS.map(([k, label]) => h("option", { value: k }, label))); s.value = g.relation; return s; })()),
      d.guardians.length > 1 ? h("button.icon-btn", { type: "button", "aria-label": "حذف", onclick: () => { d.guardians.splice(i, 1); drawG(); } }, icon("x")) : h("span"))),
      d.guardians.length < 6 ? h("button.btn.btn-ghost", { type: "button", onclick: () => { d.guardians.push({ name: "", relation: "father" }); drawG(); } }, icon("plus"), " شخص آخر") : null);
    drawKids(); drawG();
    const label = h("input", { value: d.label, maxlength: 40, placeholder: "عائلة العتيبي", "data-family-label": "" , oninput: (e) => (d.label = e.target.value) });
    await openSheet({ title: f ? `تعديل ${f.label}` : "عائلة جديدة", body: [list,
      h("label.field", h("span", "اسم العائلة"), label),
      h("h3", { style: { margin: "8px 0 0", fontSize: "1rem" } }, "الأطفال"), kidsBox,
      h("h3", { style: { margin: "8px 0 0", fontSize: "1rem" } }, "مين يقدر يستلم"), gBox,
      h("p.kd-note", icon("info-circle"), "ولي الأمر يقدر يضيف السائق أو قريب من رابطه، ويظهر عند البوابة بعلامة «أضافه ولي الأمر».")],
      actions: [{ id: "save", label: "حفظ", primary: true, onClick: async (close) => {
        try {
          const r = await api.owner("family_save", { branch_id: br.id, family: { ...d, kids: d.kids.filter((x) => x.first_name.trim()), guardians: d.guardians.filter((g) => g.name.trim()) } });
          close(true);
          toast("تم الحفظ");
          await families();
          if (r.link) showLink(d.label, r.link, true);
        } catch (e) { toast(errorText(e), { error: true }); }
      } }, { label: "إلغاء", ghost: true }] });
  }

  async function newLink(f) {
    if (!(await confirmSheet(`رابط جديد لـ${f.label}؟`, "الرابط مخفي حتى عنّا، فنصنع رابط جديد ونوقف القديم. أرسله لولي الأمر بعدها.", "أنشئ الرابط", "إلغاء"))) return;
    try { const r = await api.owner("family_link", { family_id: f.id }); showLink(f.label, r.link, false); }
    catch (e) { toast(errorText(e), { error: true }); }
  }

  function showLink(label, link, isNew) {
    const msg = `أهلاً ${label}، هذا رابط «استلام آمن» من ${bz.name}:\n${link}\nمنه تعرف حضور طفلك، وتضغط «أنا في الطريق» قبل الاستلام، وتشوف رمز الاستلام اليومي.`;
    openSheet({ title: isNew ? "تمت الإضافة. أرسل الرابط" : "الرابط الجديد", body: [
      h("p.muted.small", "رابط خاص بالعائلة. لا تنشره في القروبات."),
      h("div", { style: { display: "grid", justifyItems: "center" } }, QR(link)),
      h("input", { value: link, readonly: true, dir: "ltr", "data-family-link": "", onclick: (e) => e.target.select() })],
      actions: [
        { id: "wa", label: "أرسل في واتساب", primary: true, onClick: () => { window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, "_blank", "noopener"); } },
        { id: "copy", label: "انسخ الرابط", onClick: async () => { try { await navigator.clipboard.writeText(link); toast("نسخنا الرابط"); } catch { toast("انسخه يدوياً من المربع"); } } },
        { label: "تم", ghost: true }] });
  }

  async function remove(f) {
    if (!(await confirmSheet(`نحذف ${f.label}؟`, "يتوقف رابطهم، وتختفي أسماء الأطفال من شاشة البوابة. السجل القديم يبقى.", "حذف", "إلغاء", true))) return;
    try { await api.owner("family_delete", { family_id: f.id }); toast("تم الحذف"); await families(); }
    catch (e) { toast(errorText(e), { error: true }); }
  }
}

