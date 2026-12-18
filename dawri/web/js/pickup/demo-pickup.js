// Demo mode copy of the safe pickup SQL (20261219000100_kids_pickup.sql): families, children, pickup people,
// the morning check-in, «أنا في الطريق», the gate hand-over against the family's code of the day, and the log.
export const PICKUP_CATEGORIES = ["nursery", "kids_sports"];
export const isPickup = (category) => PICKUP_CATEGORIES.includes(category);
export const RELATIONS = { mother: "الأم", father: "الأب", parent: "ولي الأمر", driver: "السائق", grandparent: "الجد أو الجدة", relative: "قريب", nanny: "المربية", other: "شخص مفوّض" };

// the same code all day for a family, different every day (the real one is an HMAC in the database)
export function demoPickupCode(familyId, day) {
  let h = 2166136261;
  for (const c of `${familyId}:${day}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return String(1000 + (h % 9000));
}

function seedPickup(uid, iso, day) {
  const P = { families: [], kids: [], guardians: [], days: {}, requests: {}, log: [], denied: [] };
  const now = Date.now(), ago = (m) => iso(now - m * 60000);
  const fam = (branch_id, label, token, kids, guardians, today = {}) => {
    const f = { id: uid(), branch_id, label, token, is_active: true, created_at: ago(60 * 24 * 30) };
    P.families.push(f);
    const ks = kids.map(([first_name, group_name], i) => ({ id: uid(), branch_id, family_id: f.id, first_name, group_name, is_active: true, created_at: ago(60 * 24 * 30 - i) }));
    const gs = guardians.map(([name, relation, added_by = "owner"], i) => ({ id: uid(), family_id: f.id, name, relation, added_by, is_active: true, created_at: ago(60 * 24 * 30 - i) }));
    P.kids.push(...ks); P.guardians.push(...gs);
    const log = (kind, actor, extra = {}) => P.log.push({ id: P.log.length + 1, branch_id, family_id: f.id, kid_id: null, kid_name: null, day, kind, actor, device_label: actor === "staff" ? "بوابة الاستقبال" : null, guardian_name: null, ...extra });
    for (const k of ks) {
      if (today.absent) { P.days[`${k.id}|${day}`] = { absent: true, checked_in_at: null, picked_up_at: null, picked_up_by: null }; log("absent", "staff", { kid_id: k.id, kid_name: k.first_name, at: ago(300) }); continue; }
      if (!today.in) continue;
      P.days[`${k.id}|${day}`] = { absent: false, checked_in_at: ago(today.in), picked_up_at: null, picked_up_by: null };
      log("check_in", "staff", { kid_id: k.id, kid_name: k.first_name, at: ago(today.in) });
    }
    if (today.way != null) {
      const g = gs[today.by ?? 0], who = `${g.name} · ${RELATIONS[g.relation]}`;
      P.requests[`${f.id}|${day}`] = { family_id: f.id, branch_id, guardian_id: g.id, guardian_name: who, on_way_at: ago(today.way), eta_at: iso(now + (today.eta ?? 0) * 60000),
        ready_at: today.ready ? ago(today.ready) : null, arrived_at: today.arrived ? ago(today.arrived) : null, done_at: null, cancelled_at: null };
      log("on_way", "parent", { guardian_name: who, at: ago(today.way) });
      if (today.ready) log("ready", "staff", { guardian_name: who, at: ago(today.ready) });
      if (today.arrived) log("arrived", "parent", { guardian_name: who, at: ago(today.arrived) });
    }
    if (today.out) {
      const g = gs[0], who = `${g.name} · ${RELATIONS[g.relation]}`;
      for (const k of ks) {
        Object.assign(P.days[`${k.id}|${day}`], { picked_up_at: ago(today.out), picked_up_by: who });
        log("handover", "staff", { kid_id: k.id, kid_name: k.first_name, guardian_name: who, at: ago(today.out) });
      }
    }
    return f;
  };
  const B = "br-baraem", N = "br-nojoom";
  fam(B, "عائلة العتيبي", "demo-family-otaibi-0000000000000000", [["سلمان", "الفراشات"], ["نورة", "العصافير"]],
    [["أم سلمان", "mother"], ["أبو سلمان", "father"], ["رفيق", "driver", "parent"]], { in: 280 });
  fam(B, "عائلة الشهري", "demo-family-shehri-0000000000000000", [["ريم", "الفراشات"]], [["أم ريم", "mother"], ["أبو ريم", "father"]], { in: 270, way: 4, eta: 8 });
  fam(B, "عائلة القحطاني", "demo-family-qahtani-000000000000000", [["فيصل", "النجوم"]], [["أبو فيصل", "father"]], { in: 265, way: 14, eta: 0, ready: 6, arrived: 2 });
  fam(B, "عائلة الدوسري", "demo-family-dosari-0000000000000000", [["جود", "العصافير"]], [["أم جود", "mother"]], { in: 285, out: 35 });
  fam(B, "عائلة الحربي", "demo-family-harbi-00000000000000000", [["تركي", "النجوم"]], [["أم تركي", "mother"]], { absent: true });
  fam(B, "عائلة المطيري", "demo-family-mutairi-000000000000000", [["لين", "الفراشات"], ["عمر", "النجوم"]], [["أم لين", "mother"], ["الجدة أم سعد", "grandparent"]], {});
  fam(N, "عائلة الزهراني", "demo-family-zahrani-000000000000000", [["عبدالله", "تحت ١٠"]], [["أبو عبدالله", "father"], ["سائق العائلة", "driver"]], { in: 50 });
  fam(N, "عائلة الغامدي", "demo-family-ghamdi-0000000000000000", [["يوسف", "تحت ٨"], ["خالد", "تحت ١٠"]], [["أبو يوسف", "father"]], { in: 55, way: 3, eta: 10 });
  fam(N, "عائلة السبيعي", "demo-family-subaie-0000000000000000", [["مازن", "تحت ٨"]], [["أم مازن", "mother"]], { in: 45 });
  P.log.sort((a, b) => (a.at < b.at ? -1 : 1));
  return P;
}

export function pickupApi({ getDb, commit, fail, uid, iso, dayOf, branch, biz, ownedBranch, base }) {
  const P = () => { if (!getDb().pickup) { getDb().pickup = seedPickup(uid, iso, dayOf()); commit(null); } return getDb().pickup; };
  const today = () => dayOf();
  const rel = (g) => `${g.name} · ${RELATIONS[g.relation] ?? RELATIONS.other}`;
  const famByToken = (tok) => P().families.find((f) => f.is_active && f.token && f.token === tok) ?? fail("family_not_found");
  const kidsOf = (fid) => P().kids.filter((k) => k.family_id === fid && k.is_active);
  const guardiansOf = (fid) => P().guardians.filter((g) => g.family_id === fid && g.is_active)
    .map((g) => ({ id: g.id, name: g.name, relation: g.relation, relation_ar: RELATIONS[g.relation], added_by: g.added_by }));
  const dayRow = (kid) => P().days[`${kid}|${today()}`];
  const openReq = (fid) => { const r = P().requests[`${fid}|${today()}`]; return r && !r.done_at && !r.cancelled_at ? r : null; };
  const pub = (b) => branch(b)?.public_id;
  function status(k) {
    const d = dayRow(k.id), r = openReq(k.family_id);
    if (d?.picked_up_at) return "picked_up";
    if (d?.absent) return "absent";
    if (!d?.checked_in_at) return "expected";
    if (r) return r.arrived_at ? "at_gate" : r.ready_at ? "ready" : "coming";
    return "in_class";
  }
  const kidView = (k) => { const d = dayRow(k.id); return { id: k.id, family_id: k.family_id, first_name: k.first_name, group_name: k.group_name, status: status(k),
    checked_in_at: d?.checked_in_at ?? null, picked_up_at: d?.picked_up_at ?? null, picked_up_by: d?.picked_up_by ?? null }; };
  const reqView = (r) => (r ? { guardian_id: r.guardian_id, guardian_name: r.guardian_name, on_way_at: r.on_way_at, eta_at: r.eta_at, ready_at: r.ready_at, arrived_at: r.arrived_at, done_at: r.done_at } : null);
  const log = (f, kind, actor, extra = {}) => P().log.push({ id: P().log.length + 1, branch_id: f.branch_id, family_id: f.id, kid_id: null, kid_name: null, day: today(), kind, actor,
    device_label: null, guardian_name: null, at: iso(), ...extra });
  const present = (fid) => kidsOf(fid).filter((k) => { const d = dayRow(k.id); return d?.checked_in_at && !d.picked_up_at && !d.absent; });
  function closeIfDone(fid) { const r = openReq(fid); if (r && !present(fid).length) r.done_at = iso(); }
  function familyView(f) {
    const b = branch(f.branch_id), z = biz(b), r = P().requests[`${f.id}|${today()}`];
    return { family: { id: f.id, label: f.label }, branch: { name: b.name, public_id: b.public_id, phone: b.phone, category: z.category, business_name: z.name },
      day: today(), code: demoPickupCode(f.id, today()), kids: kidsOf(f.id).map(kidView), guardians: guardiansOf(f.id),
      request: r && !r.cancelled_at ? reqView(r) : null,
      log: P().log.filter((l) => l.family_id === f.id && l.day === today() && l.kind !== "denied").sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 20)
        .map((l) => ({ kind: l.kind, kid_name: l.kid_name, guardian_name: l.guardian_name, at: l.at })),
      server_time: iso() };
  }
  const done = (f) => { commit(pub(f.branch_id)); return familyView(f); };

  const customer = {
    family: ({ token }) => familyView(famByToken(token)),
    family_on_way({ token, guardian_id, minutes }) {
      const f = famByToken(token), m = Number(minutes);
      if (!Number.isInteger(m) || m < 0 || m > 90) fail("invalid_input", { field: "minutes" });
      const g = P().guardians.find((x) => x.id === guardian_id && x.family_id === f.id && x.is_active) ?? fail("invalid_input", { field: "guardian" });
      if (!present(f.id).length) fail("nothing_to_pick");
      const key = `${f.id}|${today()}`, old = P().requests[key], keepReady = old && !old.done_at && !old.cancelled_at ? old.ready_at : null;
      P().requests[key] = { family_id: f.id, branch_id: f.branch_id, guardian_id: g.id, guardian_name: rel(g), on_way_at: iso(), eta_at: iso(Date.now() + m * 60000),
        ready_at: keepReady, arrived_at: null, done_at: null, cancelled_at: null };
      log(f, "on_way", "parent", { guardian_name: rel(g) });
      return done(f);
    },
    family_arrived({ token }) {
      const f = famByToken(token), r = openReq(f.id) ?? fail("no_request");
      if (!r.arrived_at) { r.arrived_at = iso(); log(f, "arrived", "parent", { guardian_name: r.guardian_name }); }
      return done(f);
    },
    family_cancel({ token }) {
      const f = famByToken(token), r = openReq(f.id);
      if (r) { r.cancelled_at = iso(); log(f, "cancel", "parent"); }
      return done(f);
    },
    family_guardian_add({ token, name, relation }) {
      const f = famByToken(token), nm = String(name ?? "").trim();
      if (nm.length < 2 || nm.length > 40) fail("invalid_input", { field: "name" });
      if (!RELATIONS[relation]) fail("invalid_input", { field: "relation" });
      if (guardiansOf(f.id).length >= 6) fail("too_many");
      P().guardians.push({ id: uid(), family_id: f.id, name: nm, relation, added_by: "parent", is_active: true, created_at: iso() });
      return done(f);
    },
    family_guardian_remove({ token, guardian_id }) {
      const f = famByToken(token);
      if (guardiansOf(f.id).length <= 1) fail("last_guardian");
      const g = P().guardians.find((x) => x.id === guardian_id && x.family_id === f.id);
      if (g) g.is_active = false;
      return done(f);
    },
    family_push: ({ token }) => { famByToken(token); return { ok: true }; },
  };

  const staffKid = (d, kid) => { const k = P().kids.find((x) => x.id === kid && x.branch_id === d.branch_id && x.is_active); if (!k || !P().families.find((f) => f.id === k.family_id && f.is_active)) fail("kid_not_found"); return k; };
  const famOf = (id) => P().families.find((f) => f.id === id);
  function staff(d, action, body) {
    const b = branch(d.branch_id), z = biz(b);
    if (!isPickup(z.category)) fail("not_pickup");
    switch (action) {
      case "pickup_state": {
        const fams = P().families.filter((f) => f.branch_id === b.id && f.is_active).sort((x, y) => x.label.localeCompare(y.label, "ar"));
        return { device: { id: d.id, label: d.label, language: d.language }, branch: { id: b.id, public_id: b.public_id, name: b.name, category: z.category, business_name: z.name },
          day: today(), kids: fams.flatMap((f) => kidsOf(f.id)).map(kidView).sort((x, y) => (x.group_name ?? "~").localeCompare(y.group_name ?? "~", "ar") || x.first_name.localeCompare(y.first_name, "ar")),
          families: fams.map((f) => ({ id: f.id, label: f.label, guardians: guardiansOf(f.id), request: reqView(openReq(f.id)) })), server_time: iso() };
      }
      case "pickup_check_in": {
        const k = staffKid(d, body.kid_id), key = `${k.id}|${today()}`, prev = P().days[key];
        if (prev?.picked_up_at) fail("already_picked_up");
        if (prev?.checked_in_at && !prev.absent) return { ok: true, already: true };
        P().days[key] = { absent: false, checked_in_at: iso(), picked_up_at: null, picked_up_by: null };
        log(famOf(k.family_id), "check_in", "staff", { kid_id: k.id, kid_name: k.first_name, device_label: d.label });
        return { ok: true };
      }
      case "pickup_absent": {
        const k = staffKid(d, body.kid_id), key = `${k.id}|${today()}`;
        if (P().days[key]?.picked_up_at) fail("already_picked_up");
        P().days[key] = { absent: true, checked_in_at: null, picked_up_at: null, picked_up_by: null };
        log(famOf(k.family_id), "absent", "staff", { kid_id: k.id, kid_name: k.first_name, device_label: d.label });
        closeIfDone(k.family_id);
        return { ok: true };
      }
      case "pickup_undo": {
        const k = staffKid(d, body.kid_id), key = `${k.id}|${today()}`;
        if (!P().days[key] || P().days[key].picked_up_at) fail("invalid_state");
        delete P().days[key];
        log(famOf(k.family_id), "undo", "staff", { kid_id: k.id, kid_name: k.first_name, device_label: d.label });
        return { ok: true };
      }
      case "pickup_ready": {
        const f = famOf(body.family_id), r = f && f.branch_id === b.id ? openReq(f.id) : null;
        if (!r) fail("no_request");
        r.ready_at ??= iso();
        log(f, "ready", "staff", { guardian_name: r.guardian_name, device_label: d.label });
        return { ok: true };
      }
      case "pickup_handover": {
        const f = famOf(body.family_id);
        if (!f || f.branch_id !== b.id || !f.is_active) fail("family_not_found");
        const ids = Array.isArray(body.kid_ids) ? body.kid_ids : [];
        if (!ids.length) fail("invalid_input", { field: "kids" });
        const g = P().guardians.find((x) => x.id === body.guardian_id && x.family_id === f.id && x.is_active) ?? fail("invalid_input", { field: "guardian" });
        const hour = Date.now() - 3600000, denied = () => P().log.filter((l) => l.family_id === f.id && l.kind === "denied" && Date.parse(l.at) > hour).length;
        if (denied() >= 5) fail("code_locked");
        if (!/^\d{4}$/.test(String(body.code ?? "")) || String(body.code) !== demoPickupCode(f.id, today())) {
          log(f, "denied", "staff", { guardian_name: rel(g), device_label: d.label });
          commit(b.public_id);
          fail("wrong_code", { tries_left: Math.max(0, 5 - denied()) });
        }
        const here = present(f.id).map((k) => k.id);
        if (ids.some((id) => !here.includes(id))) fail("kid_not_present");
        const who = rel(g);
        for (const id of ids) {
          Object.assign(P().days[`${id}|${today()}`], { picked_up_at: iso(), picked_up_by: who });
          log(f, "handover", "staff", { kid_id: id, kid_name: P().kids.find((k) => k.id === id).first_name, guardian_name: who, device_label: d.label });
        }
        closeIfDone(f.id);
        return { ok: true, count: ids.length, picked_up_by: who };
      }
      default: return undefined;
    }
  }

  function owner(user, action, body) {
    switch (action) {
      case "kids": {
        const b = ownedBranch(user, body.branch_id);
        const fams = P().families.filter((f) => f.branch_id === b.id && f.is_active).sort((x, y) => x.label.localeCompare(y.label, "ar"));
        const all = fams.flatMap((f) => kidsOf(f.id)).map(status), c = (...s) => all.filter((x) => s.includes(x)).length;
        return { day: today(),
          counts: { total: all.length, present: c("in_class", "coming", "ready", "at_gate"), expected: c("expected"), absent: c("absent"), picked_up: c("picked_up"), waiting: c("coming", "ready", "at_gate") },
          families: fams.map((f) => { const r = openReq(f.id); return { id: f.id, label: f.label, has_link: !!f.token,
            kids: kidsOf(f.id).map((k) => ({ id: k.id, first_name: k.first_name, group_name: k.group_name, status: status(k) })), guardians: guardiansOf(f.id),
            request: r ? { guardian_name: r.guardian_name, eta_at: r.eta_at, ready_at: r.ready_at, arrived_at: r.arrived_at } : null }; }),
          groups: [...new Set(fams.flatMap((f) => kidsOf(f.id)).map((k) => k.group_name).filter(Boolean))] };
      }
      case "family_save": {
        const b = ownedBranch(user, body.branch_id), p = body.family ?? {};
        if (!isPickup(biz(b).category)) fail("not_pickup");
        const label = String(p.label ?? "").trim();
        if (label.length < 1 || label.length > 40) fail("invalid_input", { field: "label" });
        if (!Array.isArray(p.kids) || p.kids.length < 1 || p.kids.length > 8) fail("invalid_input", { field: "kids" });
        if (!Array.isArray(p.guardians) || p.guardians.length < 1 || p.guardians.length > 6) fail("invalid_input", { field: "guardians" });
        for (const k of p.kids) { const n = String(k.first_name ?? "").trim(); if (n.length < 1 || n.length > 30 || String(k.group_name ?? "").length > 30) fail("invalid_input", { field: "kids" }); }
        for (const g of p.guardians) { const n = String(g.name ?? "").trim(); if (n.length < 2 || n.length > 40 || (g.relation && !RELATIONS[g.relation])) fail("invalid_input", { field: "kids" }); }
        let f, tok = null;
        if (p.id) { f = P().families.find((x) => x.id === p.id && x.branch_id === b.id && x.is_active) ?? fail("not_found"); f.label = label; }
        else { tok = `demo-family-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`.slice(0, 36); f = { id: uid(), branch_id: b.id, label, token: tok, is_active: true, created_at: iso() }; P().families.push(f); }
        const keepK = p.kids.map((k) => {
          const ex = k.id && P().kids.find((x) => x.id === k.id && x.family_id === f.id);
          if (ex) { ex.first_name = k.first_name.trim(); ex.group_name = String(k.group_name ?? "").trim() || null; ex.is_active = true; return ex.id; }
          const n = { id: uid(), branch_id: b.id, family_id: f.id, first_name: k.first_name.trim(), group_name: String(k.group_name ?? "").trim() || null, is_active: true, created_at: iso() };
          P().kids.push(n); return n.id;
        });
        P().kids.filter((k) => k.family_id === f.id && !keepK.includes(k.id)).forEach((k) => { k.is_active = false; });
        const keepG = p.guardians.map((g) => {
          const ex = g.id && P().guardians.find((x) => x.id === g.id && x.family_id === f.id);
          if (ex) { ex.name = g.name.trim(); ex.relation = g.relation ?? "parent"; ex.is_active = true; return ex.id; }
          const n = { id: uid(), family_id: f.id, name: g.name.trim(), relation: g.relation ?? "parent", added_by: "owner", is_active: true, created_at: iso() };
          P().guardians.push(n); return n.id;
        });
        P().guardians.filter((g) => g.family_id === f.id && !keepG.includes(g.id)).forEach((g) => { g.is_active = false; });
        commit(b.public_id);
        return { ok: true, family_id: f.id, token: tok, link: tok ? `${base()}k/${tok}` : null };
      }
      case "family_link": {
        const f = P().families.find((x) => x.id === body.family_id && x.is_active) ?? fail("forbidden");
        ownedBranch(user, f.branch_id);
        f.token = `demo-family-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`.slice(0, 36);
        commit(pub(f.branch_id));
        return { ok: true, token: f.token, link: `${base()}k/${f.token}` };
      }
      case "family_delete": {
        const f = P().families.find((x) => x.id === body.family_id && x.is_active) ?? fail("forbidden");
        ownedBranch(user, f.branch_id);
        f.is_active = false; f.token = null;
        P().kids.filter((k) => k.family_id === f.id).forEach((k) => { k.is_active = false; });
        P().guardians.filter((g) => g.family_id === f.id).forEach((g) => { g.is_active = false; });
        commit(pub(f.branch_id));
        return { ok: true };
      }
      case "pickup_log": {
        const b = ownedBranch(user, body.branch_id), day = body.day || today();
        return { day, events: P().log.filter((l) => l.branch_id === b.id && l.day === day).sort((a, c) => (a.at < c.at ? 1 : -1))
          .map((l) => ({ kind: l.kind, actor: l.actor, kid_name: l.kid_name, guardian_name: l.guardian_name, device_label: l.device_label, family: famOf(l.family_id)?.label ?? null, at: l.at })) };
      }
      default: return undefined;
    }
  }

  return { customer, staff, owner };
}
