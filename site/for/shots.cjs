// Screenshots for the sector pages (/for/<sector>/), taken from the in-browser demo.
// Run: node scripts/serve-web.mjs 8899 (from dawri/), then: node site/for/shots.cjs
// The salon shots reuse the demo barber shop, renamed to a women's salon with its own services.
const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");
// icons/fonts come from jsDelivr; serve them from a local npm folder when that host is blocked (CDN_MIRROR=<dir with node_modules>)
const MIRROR = process.env.CDN_MIRROR;
async function mirror(ctx) {
  if (!MIRROR) return;
  await ctx.route(/cdn\.jsdelivr\.net\/npm\//, (route) => {
    const m = new URL(route.request().url()).pathname.match(/^\/npm\/((?:@[^/]+\/)?[^@/]+)@[^/]+\/(.*)$/);
    const file = m && path.join(MIRROR, "node_modules", m[1], m[2]);
    if (!file || !fs.existsSync(file)) return route.abort();
    const type = file.endsWith(".css") ? "text/css" : file.endsWith(".js") ? "text/javascript" : file.endsWith(".woff2") ? "font/woff2" : "application/octet-stream";
    route.fulfill({ status: 200, contentType: type, body: fs.readFileSync(file) });
  });
}
const BASE = process.env.BASE || "http://localhost:8899";
const out = (f) => path.join(__dirname, "img", f);

const SALON = (db) => {
  const biz = db.businesses.find((b) => b.id === "biz-aseel"); Object.assign(biz, { name: "صالون لمسة", category: "salon" });
  const br = db.branches.find((b) => b.id === "br-aseel"); br.name = "صالون لمسة · النرجس";
  const names = { "svc-hair": "قص شعر", "svc-beard": "سشوار", "svc-both": "صبغة" };
  db.services.forEach((s) => { if (names[s.id]) s.name = names[s.id]; });
  const pros = { "pr-1": "نورة", "pr-2": "ريم", "pr-3": "هيا" };
  db.providers.forEach((p) => { if (pros[p.id]) p.display_name = pros[p.id]; });
};

async function sector(browser, key, mutate) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: "dark" });
  await ctx.addInitScript(() => { localStorage.setItem("dawri.demo.auto", "false"); localStorage.setItem("dawri.theme", '"dark"'); });
  await mirror(ctx);
  // marketing shots: hide the «وضع تجريبي» strip (the page says these are demo screens)
  await ctx.addInitScript(() => document.addEventListener("DOMContentLoaded", () => {
    const st = document.createElement("style"); st.textContent = ".demo-strip{display:none!important}"; document.head.append(st); }));
  const page = await ctx.newPage();
  const staff = await ctx.newPage();
  await staff.goto(BASE + "/staff/pair#demo-staff-aseel-chair1-000000000000"); await staff.waitForURL(/\/staff$/);
  if (mutate) {
    await staff.evaluate((src) => { const k = "dawri.demo.v3"; const db = JSON.parse(localStorage.getItem(k)); (new Function("db", src))(db); localStorage.setItem(k, JSON.stringify(db)); },
      `(${mutate.toString()})(db)`);
    await staff.reload();
  }
  for (let i = 0; i < 3; i++) {   // a little queue so the screens have something to show
    await staff.getByTestId("add-walkin").click(); await staff.click('[data-action="walkin-confirm"]');
    await staff.getByTestId("walkin-number").waitFor(); await staff.getByRole("button", { name: "تمام" }).click();
  }
  await staff.getByTestId("call-next").click();
  await page.goto(BASE + "/s/aseel2026?stay"); await page.waitForSelector("[data-testid=shop-header]"); await page.waitForTimeout(600);
  await page.screenshot({ path: out(`${key}-shop.png`) });
  await page.getByTestId("chairs-board").screenshot({ path: out(`${key}-chairs.png`) });
  await page.getByTestId("take-number").first().click(); await page.click('[data-action="join-confirm"]');
  await page.waitForURL(/\/t\//); await page.waitForTimeout(900);
  await page.screenshot({ path: out(`${key}-ticket.png`) });
  await staff.waitForTimeout(300); await staff.screenshot({ path: out(`${key}-staff.png`) });
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  await sector(browser, "barber");
  await sector(browser, "salon", SALON);
  await browser.close();
})();
