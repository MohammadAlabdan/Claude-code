// «استلام آمن» gate screen: the staff device of a nursery or a kids' academy. Arabic only.
// Morning: tap each child in. Afternoon: families say they are on the way, staff bring the child, and hand over
// only to a person on the family's list who gives the family's code of the day.
import { h, icon, store, fill, vibrate } from "../ui/dom.js";
import { num, errorText } from "../i18n.js";
import { openSheet, confirmSheet } from "../ui/sheet.js";
import { toast } from "../ui/toast.js";
import { Keypad } from "../ui/keypad.js";
import { avatar, sticker, minutesLeft, etaText, at, colorOf } from "../pickup/ui.js";

export async function renderGate(ctx) {
  const { api, shell } = ctx;
  let s, offset = 0, group = store.get("dawri.gate.group") ?? "";
  const root = h("div.kd");
  const offlineBar = h("div.offline-bar", { hidden: navigator.onLine, role: "status" }, "انقطع الإنترنت. التسليم يحتاج اتصال، انتظر لين يرجع.");

  async function load() {
    s = await api.staff("pickup_state");
    offset = Date.parse(s.server_time) - Date.now();
    shell.setTitle(`${s.branch.business_name} · ${s.device.label}`);
    if (group && !s.kids.some((k) => k.group_name === group)) group = "";
    paint();
  }
  await load();
  fill(shell.content, offlineBar, root);

  let busy = false;
  const reload = async () => { if (busy) return; busy = true; try { await load(); } catch { /* keep the last state */ } finally { busy = false; } };
  const unsub = api.subscribe(s.branch.public_id, reload, 5000);
  const poll = setInterval(reload, 15000);
  const onOnline = () => { offlineBar.hidden = true; reload(); }, onOffline = () => { offlineBar.hidden = false; };
  window.addEventListener("online", onOnline); window.addEventListener("offline", onOffline);
  let wake = null;
  const keepAwake = async () => { try { if (document.visibilityState === "visible") wake = await navigator.wakeLock?.request("screen"); } catch { /* unsupported */ } };
  keepAwake(); document.addEventListener("visibilitychange", keepAwake);
  ctx.onCleanup(() => { unsub(); clearInterval(poll); window.removeEventListener("online", onOnline); window.removeEventListener("offline", onOffline);
    document.removeEventListener("visibilitychange", keepAwake); wake?.release?.(); });

  async function act(action, body, ok) {
    try { const r = await api.staff(action, body); vibrate(25); if (ok) toast(ok); await reload(); return r ?? true; }
    catch (e) { toast(errorText(e), { error: true }); return null; }
  }

  function fam(id) { return s.families.find((f) => f.id === id); }
  function kidsOf(fid) { return s.kids.filter((k) => k.family_id === fid); }
  function here(k) { return ["in_class", "coming", "ready", "at_gate"].includes(k.status); }

  function paint() {
    const c = (...st) => s.kids.filter((k) => st.includes(k.status)).length;
    const open = s.families.filter((f) => f.request && kidsOf(f.id).some(here))
      .sort((a, b) => (!!b.request.arrived_at - !!a.request.arrived_at) || (!!b.request.ready_at - !!a.request.ready_at) || (Date.parse(a.request.eta_at) - Date.parse(b.request.eta_at)));
    const groups = [...new Set(s.kids.map((k) => k.group_name).filter(Boolean))];
    const shown = s.kids.filter((k) => !group || k.group_name === group);
    const expected = shown.filter((k) => k.status === "expected");
    fill(root,
      h("div.kd-counts",
        h("div.kd-count.c2", h("b", num(c("in_class", "coming", "ready", "at_gate"))), h("span", "حاضر")),
        h("div.kd-count.c0", h("b", num(open.length)), h("span", "أهل في الطريق")),
        h("div.kd-count.c4", h("b", num(c("picked_up"))), h("span", "تم الاستلام")),
        h("div.kd-count.c1", h("b", num(c("expected"))), h("span", "لم يصل"))),
      open.length ? h("section.stack", { "aria-label": "الاستلام الحين" },
        h("h2", { style: { margin: "4px 0 0", fontSize: "1.2rem" } }, "الاستلام الحين"),
        ...open.map(famCard)) : h("p.kd-note", icon("route"), "لا أحد في الطريق الحين. لما يضغط ولي الأمر «أنا في الطريق» يظهر هنا."),
      h("div.row", { style: { justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" } },
        h("h2", { style: { margin: 0, fontSize: "1.2rem" } }, "الأطفال اليوم"),
        expected.length ? h("button.btn", { type: "button", "data-action": "all-in", onclick: async () => {
          if (!(await confirmSheet(`تسجيل حضور ${num(expected.length)} ${group ? `في ${group}` : ""}؟`, expected.map((k) => k.first_name).join("، "), "سجّل الحضور", "إلغاء"))) return;
          for (const k of expected) await api.staff("pickup_check_in", { kid_id: k.id }).catch(() => {});
          vibrate(40); toast("تم تسجيل الحضور ✓"); reload();
        } }, icon("checks"), ` حضور الكل (${num(expected.length)})`) : null),
      groups.length > 1 ? h("div.chips", ["", ...groups].map((g) => h("button.chip", { type: "button", "aria-pressed": String(g === group), "data-group": g,
        onclick: () => { group = g; store.set("dawri.gate.group", g); paint(); } }, g || "الكل"))) : null,
      shown.length ? h("div.kd-grid", shown.map(tile)) : h("div.empty", icon("mood-kid"), h("p", "ما فيه أطفال مسجّلين. صاحب الحساب يضيف العائلات من لوحة التحكم.")));
  }

  function famCard(f) {
    const r = f.request, left = minutesLeft(r.eta_at, offset), kids = kidsOf(f.id).filter(here);
    return h(`article.kd-fam${r.arrived_at ? ".at" : ""}`, { "data-family": f.id },
      h("div.kd-fam-top", h("span.kd-dot", icon(r.arrived_at ? "hand-stop" : "car")),
        h("div.grow", h("b", f.label), h("span.muted.small", r.guardian_name)),
        h("div.kd-eta", r.arrived_at ? h("span", "عند البوابة") : etaText(left), h("small", r.arrived_at ? at(r.arrived_at) : "الوصول"))),
      h("div.kd-kidchips", kids.map((k) => h("span.kd-kidchip", avatar(k), k.first_name, k.group_name ? h("span.muted.small", ` · ${k.group_name}`) : null))),
      h("div.row", { style: { gap: "8px" } },
        r.ready_at ? h("span.kd-sticker.s-ready", icon("door-enter"), `جاهز ${at(r.ready_at)}`)
          : h("button.btn", { type: "button", "data-action": "ready", style: { flex: 1 }, onclick: () => act("pickup_ready", { family_id: f.id }, "أبلغنا ولي الأمر إن الطفل جاهز") }, icon("door-enter"), " جاهز عند البوابة"),
        h("button.btn.btn-primary", { type: "button", "data-action": "handover", style: { flex: 1 }, onclick: () => handover(f) }, icon("heart-handshake"), " سلّم")));
  }

  function tile(k) {
    return h(`button.kd-tile.s-${k.status}.${colorOf(k.id)}`, { type: "button", "data-kid": k.id, "data-status": k.status, onclick: () => kidSheet(k) },
      avatar(k), h("b", k.first_name), k.group_name ? h("span.muted.small", k.group_name) : null, sticker(k.status));
  }

  async function kidSheet(k) {
    const f = fam(k.family_id);
    const info = [h("p.muted", `${f?.label ?? ""}${k.group_name ? ` · ${k.group_name}` : ""}`),
      k.checked_in_at ? h("p.small", `وصل ${at(k.checked_in_at)}`) : null,
      k.picked_up_at ? h("p.small", `استلمه ${k.picked_up_by} الساعة ${at(k.picked_up_at)}`) : null];
    const actions = k.status === "expected" ? [
      { id: "check-in", label: "حضر ✓", primary: true, onClick: async (close) => { if (await act("pickup_check_in", { kid_id: k.id }, `تسجيل حضور: ${k.first_name} ✓`)) close(); } },
      { id: "absent", label: "غائب اليوم", onClick: async (close) => { if (await act("pickup_absent", { kid_id: k.id }, `${k.first_name}: غائب`)) close(); } }]
      : here(k) ? [
        { id: "handover", label: "سلّم الطفل", primary: true, onClick: (close) => { close(); handover(f, k.id); } },
        { id: "undo", label: "تراجع عن الحضور", ghost: true, onClick: async (close) => { if (await act("pickup_undo", { kid_id: k.id }, "رجع إلى «لم يصل»")) close(); } }]
      : k.status === "absent" ? [{ id: "undo", label: "تراجع (ما هو غائب)", onClick: async (close) => { if (await act("pickup_undo", { kid_id: k.id }, "رجع إلى «لم يصل»")) close(); } }]
      : [];
    await openSheet({ title: k.first_name, body: info, actions: [...actions, { label: "إغلاق", ghost: true }] });
  }

  async function handover(f, only) {
    const kids = kidsOf(f.id).filter(here);
    if (!kids.length) return toast("ما فيه طفل حاضر لهذي العائلة", { error: true });
    const pickKids = new Set(only ? [only] : kids.map((k) => k.id));
    let guardian = f.request?.guardian_id ?? (f.guardians.length === 1 ? f.guardians[0].id : null);
    const err = h("p.small", { role: "alert", style: { color: "var(--danger)", fontWeight: 700, minHeight: "1.2em", margin: 0 } });
    await openSheet({ title: `تسليم ${f.label}`, body: [
      h("div.kd-warn", icon("shield-check"), h("span", "اطلب الرمز من المستلم وتأكد إنه في القائمة. إذا الرمز غلط: لا تسلّم الطفل، واتصل بولي الأمر.")),
      h("h3", { style: { margin: "6px 0 0", fontSize: "1rem" } }, "الأطفال"),
      h("div.kd-pick", kids.map((k) => h("label", h("input", { type: "checkbox", checked: pickKids.has(k.id), "data-pick-kid": k.id,
        onchange: (e) => (e.target.checked ? pickKids.add(k.id) : pickKids.delete(k.id)) }), avatar(k), k.first_name))),
      h("h3", { style: { margin: "6px 0 0", fontSize: "1rem" } }, "المستلم"),
      h("div.kd-pick", f.guardians.map((g) => h("label", h("input", { type: "radio", name: "kd-guardian", checked: g.id === guardian, "data-pick-guardian": g.id,
        onchange: () => (guardian = g.id) }), h("span", g.name, h("span.muted.small", ` · ${g.relation_ar}`)), g.added_by === "parent" ? h("span.kd-by", "أضافه ولي الأمر") : null))),
      h("h3", { style: { margin: "6px 0 0", fontSize: "1rem" } }, "رمز الاستلام (٤ أرقام)"),
      err,
      h("div.kd-sheet-code", Keypad({ max: 4, enterLabel: "تأكيد التسليم", onEnter: async (code, reset) => {
        if (!guardian) { err.textContent = "اختر المستلم أولاً"; return; }
        if (!pickKids.size) { err.textContent = "اختر طفل واحد على الأقل"; return; }
        if (code.length !== 4) { err.textContent = "الرمز ٤ أرقام"; return; }
        try {
          const r = await api.staff("pickup_handover", { family_id: f.id, kid_ids: [...pickKids], guardian_id: guardian, code });
          vibrate([60, 40, 60]);
          document.querySelector(".sheet.open .sheet-actions button")?.click();
          toast(`تم التسليم ✓ إلى ${r.picked_up_by}`);
          reload();
        } catch (e) {
          reset(); vibrate([200, 80, 200]);
          err.textContent = errorText(e) + (e.code === "wrong_code" && e.extra?.tries_left != null ? ` (باقي ${num(e.extra.tries_left)} محاولات)` : "");
        }
      } }))],
      actions: [{ id: "close", label: "إلغاء", ghost: true }] });
  }
}
