// «استلام آمن» for parents: /k/{token} is the family's private link from the nursery or the kids' academy.
// The children's name tags, «أنا في الطريق», the code of the day on a chalkboard, who may pick up, and today's log.
import { h, icon, store, skeleton, fill, setSector, vibrate } from "../ui/dom.js";
import { errorText } from "../i18n.js";
import { openSheet, confirmSheet } from "../ui/sheet.js";
import { toast } from "../ui/toast.js";
import { subscribePush, pushSupported, needsInstallForPush, localNotify } from "../ui/push.js";
import { themeToggle } from "./shop.js";
import { RELATIONS, nameTag, minutesLeft, etaText, at, logList } from "../pickup/ui.js";

const SAVED = "dawri.families";
const MINUTES = [[0, "وصلت تقريباً"], [5, "٥ د"], [10, "١٠ د"], [15, "١٥ د"], [30, "٣٠ د"]];

export async function render(ctx) {
  const { api, params, shell, nav } = ctx;
  shell.setActions(themeToggle());
  shell.setTitle?.("استلام آمن");
  const saved = store.get(SAVED, []);

  // /k alone: open the saved family, or list them when there are several
  if (!params[0]) {
    if (saved.length === 1) return nav(`./k/${saved[0].token}`, { replace: true });
    setSector("nursery");
    fill(shell.content, h("div.kd",
      h("section.kd-hero", h("span.kd-cloud"), h("h1", "استلام آمن"), h("p", "افتح رابط العائلة اللي وصلك من الروضة أو الأكاديمية، ويبقى محفوظ هنا.")),
      saved.length ? h("div.stack", saved.map((f) => h("a.btn.btn-block", { href: `./k/${f.token}` }, icon("users"), ` ${f.label} · ${f.shop}`)))
        : h("div.empty", icon("link"), h("p", "ما فيه عائلة محفوظة على هذا الجوال بعد."))));
    return;
  }

  const token = params[0];
  let v, prev = null, offset = 0, chosen = store.get(`dawri.family.${token}.by`), minutes = 10;
  shell.content.append(...skeleton(3));
  const root = h("div.kd");

  async function load() {
    v = await api.customer("family", { token });
    offset = Date.parse(v.server_time) - Date.now();
    setSector(v.branch.category);
    shell.setTitle?.(v.branch.business_name);
    const list = store.get(SAVED, []).filter((f) => f.token !== token);
    store.set(SAVED, [{ token, label: v.family.label, shop: v.branch.business_name, pid: v.branch.public_id }, ...list].slice(0, 6));
    react();
    prev = v;
    paint();
  }
  try { await load(); } catch (e) {
    if (!e?.code) console.error(e);
    if (e?.code === "family_not_found") store.set(SAVED, store.get(SAVED, []).filter((f) => f.token !== token));
    fill(shell.content, h("div.empty", icon("link-off"), h("p", errorText(e)), h("p.muted.small", "إذا تغيّر الرابط، اطلب الرابط الجديد من الروضة.")));
    return;
  }
  fill(shell.content, root);

  const unsub = api.subscribe(v.branch.public_id, () => load().catch(() => {}), 8000);
  const poll = setInterval(() => load().catch(() => {}), 30000);
  const tick = setInterval(() => paint(), 30000);
  const onVis = () => document.visibilityState === "visible" && load().catch(() => {});
  document.addEventListener("visibilitychange", onVis);
  ctx.onCleanup(() => { unsub(); clearInterval(poll); clearInterval(tick); document.removeEventListener("visibilitychange", onVis); });

  // tell the parent when something changes while the page is open (the push covers when it is closed)
  function react() {
    if (!prev) return;
    for (const k of v.kids) {
      const was = prev.kids.find((x) => x.id === k.id)?.status;
      if (was === k.status) continue;
      if (k.status === "picked_up") { vibrate([200, 100, 200]); toast(`تم استلام ${k.first_name} ✓`); if (api.demo) localNotify(`تم استلام ${k.first_name}`, `المستلم: ${k.picked_up_by ?? ""}`, `./k/${token}`); }
      else if (k.status === "in_class" && was === "expected") { toast(`تسجيل حضور: ${k.first_name} ✓`); if (api.demo) localNotify(`تسجيل حضور: ${k.first_name} ✓`, "سجّلت المعلمة الحضور الحين. يوم سعيد!", `./k/${token}`); }
    }
    if (v.request?.ready_at && !prev.request?.ready_at) { vibrate([300, 120, 300]); toast("أطفالكم جاهزين عند البوابة"); if (api.demo) localNotify("جاهزين عند البوابة", "جهّزنا الاستلام، وننتظركم عند البوابة مع المعلمة.", `./k/${token}`); }
  }

  function act(action, body = {}) {
    return async () => {
      try { v = await api.customer(action, { token, ...body }); prev = v; paint(); return true; }
      catch (e) { toast(errorText(e), { error: true }); return false; }
    };
  }

  function paint() {
    const present = v.kids.filter((k) => ["in_class", "coming", "ready", "at_gate"].includes(k.status));
    const r = v.request && !v.request.done_at ? v.request : null;
    const allOut = v.kids.length && v.kids.every((k) => ["picked_up", "absent"].includes(k.status)) && v.kids.some((k) => k.status === "picked_up");
    const lead = allOut ? "تم الاستلام اليوم. توصلون بالسلامة!"
      : r?.ready_at ? "أطفالكم جاهزين عند البوابة مع المعلمة."
      : r ? "الروضة تعرف إنكم في الطريق، وبيجهّزون الاستلام."
      : present.length ? "أطفالكم في أمان. اضغط «أنا في الطريق» قبل ما تتحرك."
      : "ننتظر تسجيل الحضور من المعلمة.";
    fill(root,
      h("section.kd-hero", h("span.kd-cloud"),
        h("span.kd-shop", icon(v.branch.category === "kids_sports" ? "ball-football" : "school"), v.branch.business_name),
        h("h1", v.family.label), h("p", lead)),
      h("div.kd-tags", v.kids.map((k) => nameTag(k,
        k.status === "picked_up" ? `${at(k.picked_up_at)} · ${k.picked_up_by ?? ""}` : k.checked_in_at ? `وصل ${at(k.checked_in_at)}` : null))),
      present.length || r ? pickupCard(present, r) : null,
      present.length || r ? h("section.kd-board", { "data-code": v.code },
        h("div.kd-label", "رمز الاستلام اليوم"), h("div.kd-code", v.code),
        h("div.kd-hint", "قل الرمز للمعلمة عند البوابة. يتغيّر كل يوم، ولا ترسله إلا لمن يستلم عنك.")) : null,
      guardiansCard(),
      pushCard(),
      h("section.kd-card", h("h3", icon("notebook"), "سجل اليوم"), logList(v.log)),
      h("p.kd-note", icon("shield-lock"), "الروضة ما تسلّم الطفل إلا لشخص في قائمتكم، ومعه رمز اليوم. كل تسليم مسجّل بالوقت واسم المستلم."),
      v.branch.phone ? h("a.btn.btn-block", { href: `tel:${v.branch.phone}` }, icon("phone"), " اتصل بالروضة") : null);
  }

  function pickupCard(present, r) {
    if (r) {
      const left = minutesLeft(r.eta_at, offset), stepOn = (i) => (i === 0 ? true : i === 1 ? !!(r.ready_at || r.arrived_at) : false);
      return h("section.kd-card", { "data-request": "open" },
        h("h3", icon("car"), `${r.guardian_name} في الطريق`),
        h("div.kd-path", [["car", "في الطريق"], ["door-enter", r.ready_at ? "جاهزين عند البوابة" : "عند البوابة"], ["heart-handshake", "تم الاستلام"]]
          .map(([ic, label], i) => h(`div.st${stepOn(i) ? ".on" : ""}`, h("b", icon(ic)), label))),
        h("p.muted.small", r.arrived_at ? `وصلت البوابة ${at(r.arrived_at)}. قل الرمز للمعلمة.` : `الوصول المتوقع: ${etaText(left)}${left ? ` (${at(r.eta_at)})` : ""}`),
        r.arrived_at ? null : h("button.btn.btn-primary.btn-block.kd-go", { type: "button", "data-action": "arrived", onclick: act("family_arrived") }, icon("hand-stop"), " وصلت البوابة"),
        h("button.btn.btn-ghost.btn-block", { type: "button", "data-action": "cancel", onclick: async () => {
          if (await confirmSheet("نلغي «أنا في الطريق»؟", "الروضة بتعرف إن الاستلام تأجّل.", "نعم، ألغِ", "لا")) await act("family_cancel")();
        } }, "إلغاء"));
    }
    if (!chosen || !v.guardians.some((g) => g.id === chosen)) chosen = v.guardians[0]?.id;
    const who = h("div.chips", v.guardians.map((g) => h("button.chip", { type: "button", "aria-pressed": String(g.id === chosen), "data-guardian": g.id,
      onclick: () => { chosen = g.id; store.set(`dawri.family.${token}.by`, chosen); paint(); } }, `${g.name} · ${g.relation_ar}`)));
    const when = h("div.chips", MINUTES.map(([m, label]) => h("button.chip", { type: "button", "aria-pressed": String(m === minutes), "data-minutes": m,
      onclick: () => { minutes = m; paint(); } }, label)));
    return h("section.kd-card",
      h("h3", icon("route"), "جاي تستلم؟"),
      h("div.stack", h("span.small.muted", "مين بيستلم؟"), who),
      h("div.stack", h("span.small.muted", "متى توصل؟"), when),
      h("button.btn.btn-primary.btn-block.kd-go", { type: "button", "data-action": "on-way", onclick: act("family_on_way", { guardian_id: chosen, minutes }) },
        icon("car"), " أنا في الطريق"),
      h("p.kd-note", icon("bell"), `الروضة بتجهّز ${present.map((k) => k.first_name).join(" و") || "أطفالكم"} قبل وصولك.`));
  }

  function guardiansCard() {
    return h("section.kd-card",
      h("h3", icon("users"), "مين يقدر يستلم"),
      h("div", v.guardians.map((g) => h("div.kd-who", { "data-guardian-row": g.id },
        h("span.kd-dot", icon(g.relation === "driver" ? "steering-wheel" : "user")),
        h("div.grow", h("b", g.name), h("span.muted.small", g.relation_ar, g.added_by === "parent" ? " · أضفته أنت" : "")),
        v.guardians.length > 1 ? h("button.icon-btn", { type: "button", "aria-label": `حذف ${g.name}`, onclick: async () => {
          if (await confirmSheet(`نحذف ${g.name}؟`, "ما يقدر يستلم بعد اليوم.", "حذف", "إلغاء", true)) await act("family_guardian_remove", { guardian_id: g.id })();
        } }, icon("trash")) : null))),
      v.guardians.length < 6 ? h("button.btn.btn-block", { type: "button", "data-action": "add-guardian", onclick: addGuardian }, icon("user-plus"), " أضف شخص يستلم") : null);
  }

  async function addGuardian() {
    const name = h("input", { maxlength: 40, placeholder: "مثلاً: رفيق", autocomplete: "off" });
    const rel = h("select", RELATIONS.map(([k, label]) => h("option", { value: k }, label)));
    rel.value = "driver";
    await openSheet({ title: "شخص جديد يستلم", body: [
      h("label.field", h("span", "الاسم كما يعرفه الطاقم"), name), h("label.field", h("span", "صلته بالطفل"), rel),
      h("p.kd-note", icon("info-circle"), "يحتاج رمز اليوم عند البوابة. أرسله له في يوم الاستلام فقط.")],
      actions: [{ id: "save", label: "أضف", primary: true, onClick: async (close) => { if (await act("family_guardian_add", { name: name.value, relation: rel.value })()) close(true); } },
        { label: "إلغاء", ghost: true }] });
  }

  function pushCard() {
    if (!pushSupported() || Notification.permission === "granted") return null;
    return h("section.kd-card",
      h("h3", icon("bell-ringing"), "نبّهني"),
      h("p.muted.small", needsInstallForPush() ? "في الآيفون: أضف الصفحة للشاشة الرئيسية أولاً، بعدين فعّل التنبيه." : "نرسل لك تنبيه عند تسجيل الحضور، وعند تجهيز الاستلام، وعند التسليم."),
      h("button.btn.btn-block", { type: "button", "data-action": "push", onclick: async () => {
        try { await api.customer("family_push", { token, subscription: await subscribePush() }); toast("فعّلنا التنبيهات"); paint(); }
        catch (e) { toast(e?.message === "denied" ? "التنبيهات مقفلة من إعدادات المتصفح" : errorText(e), { error: true }); }
      } }, icon("bell"), " فعّل التنبيهات"));
  }
}

