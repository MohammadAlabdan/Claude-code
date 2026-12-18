// Real app screens for the usage guide (site/guide/shots). Run from dawri/ after `node scripts/serve-web.mjs 8899`:
//   DAWRI_CDN_MIRROR=<scratchpad>/tools node scripts/guide-shots.mjs   then  node ../brand/tools/build-kit.cjs
import { chromium } from "playwright";
import { mirrorCdn } from "../tests/e2e/cdn.js";
const OUT = new URL("../../site/guide/shots/", import.meta.url).pathname, B = "http://localhost:8899";
const browser = await chromium.launch();
const ctxFor = async (vp) => {
  const c = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, locale: "ar-SA", colorScheme: "dark" });
  await c.addInitScript(() => localStorage.setItem("dawri.demo.auto", "false"));
  const at = new Date(); at.setUTCHours(14, 0, 0, 0); await c.clock.install({ time: at });
  c.on("page", (p) => mirrorCdn(p));
  return c;
};
const shot = async (p, name) => { await p.addStyleTag({ content: ".demo-strip,.adm-warn,.contract-banner,[data-testid=whats-new]{display:none!important}" }); await p.waitForTimeout(2500); await p.screenshot({ path: OUT + name + ".png" }); console.log("ok", name); };
const phone = { width: 390, height: 844 };
// customer + staff share one context (same demo state)
const c1 = await ctxFor(phone);
const p = await c1.newPage(); await mirrorCdn(p);
await p.goto(B + "/s/aseel2026"); await shot(p, "customer-shop");
await p.locator('[data-service="d0000000-0000-4000-8000-000000000022"], [data-service="svc-beard"]').getByTestId("take-number").click();
await p.click('[data-action="join-confirm"]'); await p.waitForURL(/\/t\//); await shot(p, "customer-ticket");
const s = await c1.newPage();
await s.goto(B + "/staff/pair#demo-staff-aseel-chair1-000000000000"); await s.waitForURL(/\/staff$/); await shot(s, "staff");
// owner
const c2 = await ctxFor(phone); const o = await c2.newPage();
await o.goto(B + "/owner"); await o.click('[data-demo-login="barber@demo.dawri.app"]'); await o.locator(".tabbar").waitFor();
await shot(o, "owner-home");
await o.goto(B + "/owner/pulse"); await shot(o, "owner-pulse");
// admin (desktop)
const c3 = await ctxFor({ width: 1280, height: 800 }); const a = await c3.newPage();
await a.goto(B + "/admin"); await a.click('[data-demo-login="admin@demo.dawri.app"]'); await a.locator(".kpi.hero").waitFor();
await shot(a, "admin-overview");
await a.click('[data-tab="follow"]'); await shot(a, "admin-follow");
await browser.close();
