// Shared pieces of «استلام آمن»: status words, crayon colours, name tags and the time helpers.
import { h, icon } from "../ui/dom.js";
import { num, time } from "../i18n.js";

export const PICKUP_CATEGORIES = ["nursery", "kids_sports"];
export const isPickup = (category) => PICKUP_CATEGORIES.includes(category);

export const RELATIONS = [["mother", "الأم"], ["father", "الأب"], ["driver", "السائق"], ["grandparent", "الجد أو الجدة"], ["relative", "قريب"], ["nanny", "المربية"], ["parent", "ولي الأمر"], ["other", "شخص مفوّض"]];
export const relationAr = (r) => (RELATIONS.find(([k]) => k === r) ?? RELATIONS.at(-1))[1];

export const STATUS = {
  expected: ["لم يصل بعد", "clock"],
  in_class: ["في الصف", "pencil"],
  coming: ["أهله في الطريق", "car"],
  ready: ["جاهز عند البوابة", "door-enter"],
  at_gate: ["أهله عند البوابة", "hand-stop"],
  picked_up: ["تم الاستلام", "circle-check"],
  absent: ["غائب اليوم", "moon"],
};
export const statusAr = (s) => STATUS[s]?.[0] ?? s;

// the same child keeps the same crayon colour on every screen
export function colorOf(id = "") { let n = 0; for (const c of String(id)) n = (n * 31 + c.charCodeAt(0)) >>> 0; return `c${n % 5}`; }
export const initial = (name = "") => [...String(name).trim()][0] ?? "؟";

export function sticker(status) {
  const [label, ic] = STATUS[status] ?? [status, "point"];
  return h(`span.kd-sticker.s-${status}`, icon(ic), label);
}
export const avatar = (kid) => h(`span.kd-av.${colorOf(kid.id)}`, { "aria-hidden": "true" }, initial(kid.first_name));

export function nameTag(kid, when) {
  return h(`div.kd-tag.${colorOf(kid.id)}`, { "data-kid": kid.id, "data-status": kid.status },
    h("span.kd-band"), avatar(kid), h("div.kd-name", kid.first_name), kid.group_name ? h("div.kd-group", kid.group_name) : null, sticker(kid.status),
    when ? h("div.kd-when", when) : null);
}

export function minutesLeft(iso, serverOffset = 0) {
  if (!iso) return null;
  return Math.max(0, Math.round((Date.parse(iso) - (Date.now() + serverOffset)) / 60000));
}
export const etaText = (m) => (m == null ? "" : m <= 0 ? "الحين" : `${num(m)} د`);
export const at = (iso) => (iso ? time(iso) : "");

export const LOG_AR = {
  check_in: (e) => `سُجّل حضور ${e.kid_name ?? ""}`,
  absent: (e) => `${e.kid_name ?? ""} غائب اليوم`,
  undo: (e) => `تراجع عن تسجيل ${e.kid_name ?? ""}`,
  on_way: (e) => `${e.guardian_name ?? "ولي الأمر"} في الطريق`,
  cancel: () => "أُلغي «أنا في الطريق»",
  ready: () => "جهّزت الروضة الاستلام عند البوابة",
  arrived: (e) => `${e.guardian_name ?? "ولي الأمر"} وصل البوابة`,
  handover: (e) => `تم تسليم ${e.kid_name ?? ""} إلى ${e.guardian_name ?? ""}`,
  denied: (e) => `رمز خاطئ عند البوابة${e.guardian_name ? ` (${e.guardian_name})` : ""}`,
};
export const LOG_ICON = { check_in: "pencil", absent: "moon", undo: "arrow-back-up", on_way: "car", cancel: "x", ready: "door-enter", arrived: "hand-stop", handover: "circle-check", denied: "shield-x" };

export function logList(events, { family = false } = {}) {
  if (!events?.length) return h("p.muted.small", "لا شيء مسجّل اليوم بعد.");
  return h("div.kd-log", events.map((e) => h(`div.kd-ev${e.kind === "denied" ? ".bad" : ""}`, h("time", at(e.at)),
    h("span", icon(LOG_ICON[e.kind] ?? "point"), " ", (LOG_AR[e.kind] ?? (() => e.kind))(e), family && e.family ? h("span.muted", ` · ${e.family}`) : null,
      e.device_label ? h("span.muted.small", ` · ${e.device_label}`) : null))));
}
