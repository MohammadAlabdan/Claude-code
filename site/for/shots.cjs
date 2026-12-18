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
const afternoon = () => { const d = new Date(); d.setUTCHours(14, 0, 0, 0); return d; };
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
  await ctx.clock.install({ time: afternoon() });   // shops take numbers until half an hour before closing: shoot at 5 pm Riyadh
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

async function newCtx(browser) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: "dark" });
  await ctx.clock.install({ time: afternoon() });   // shops take numbers until half an hour before closing: shoot at 5 pm Riyadh
  await ctx.addInitScript(() => { localStorage.setItem("dawri.demo.auto", "false"); localStorage.setItem("dawri.theme", '"dark"'); });
  await mirror(ctx);
  await ctx.addInitScript(() => document.addEventListener("DOMContentLoaded", () => {
    const st = document.createElement("style"); st.textContent = ".demo-strip{display:none!important}"; document.head.append(st); }));
  return ctx;
}

// Café («ادفع وانتظر»): order number from the receipt → «قيد التحضير» → the barista taps the number → «طلبك جاهز».
async function cafe(browser) {
  const ctx = await newCtx(browser);
  const page = await ctx.newPage();
  await page.goto(BASE + "/s/rukn2026?stay"); await page.waitForSelector("[data-testid=shop-header]"); await page.waitForTimeout(600);
  await page.screenshot({ path: out("cafe-shop.png") });
  await page.getByTestId("track-order").click(); await page.fill("#receipt-code", "88"); await page.waitForTimeout(300);
  await page.screenshot({ path: out("cafe-receipt.png") });
  await page.click('[data-action="receipt-confirm"]'); await page.waitForURL(/\/t\//); await page.waitForTimeout(900);
  await page.screenshot({ path: out("cafe-ticket.png") });
  const kitchen = await ctx.newPage();
  await kitchen.goto(BASE + "/staff/pair#demo-staff-rukn-kitchen-000000000000"); await kitchen.waitForURL(/\/staff$/);
  for (const d of "88") await kitchen.locator(".keypad button", { hasText: d }).first().click();
  await kitchen.waitForTimeout(300); await kitchen.screenshot({ path: out("cafe-staff.png") });
  await kitchen.getByRole("button", { name: "جاهز" }).click();
  await page.getByTestId("called-overlay").waitFor({ timeout: 15000 }); await page.waitForTimeout(700);
  await page.screenshot({ path: out("cafe-ready.png") });
  await ctx.close();
}

// Car wash («سلّم وارجع»): the front desk registers the car → the driver scans → stages → «جاهزة للاستلام».
async function carwash(browser) {
  const ctx = await newCtx(browser);
  const staff = await ctx.newPage();
  await staff.goto(BASE + "/staff/pair#demo-staff-lamaa-front-0000000000000"); await staff.waitForURL(/\/staff$/);
  // the demo front desk speaks Bengali; the marketing page shows it in Arabic
  await staff.evaluate(() => { const k = "dawri.demo.v3"; const db = JSON.parse(localStorage.getItem(k));
    db.devices.forEach((d) => { if (d.id === "dev-lamaa") d.language = "ar"; }); localStorage.setItem(k, JSON.stringify(db)); });
  await staff.reload(); await staff.getByTestId("dropoff-new").waitFor();
  await staff.addStyleTag({ content: "[data-testid=claim-url]{display:none!important}" });
  await staff.getByTestId("dropoff-new").click(); await staff.fill("#dropoff-label", "كامري بيضاء ١٢٣٤");
  await staff.click('[data-action="dropoff-create"]');
  const url = (await staff.getByTestId("claim-url").innerText()).trim(); await staff.waitForTimeout(500);
  await staff.screenshot({ path: out("carwash-qr.png") });
  await staff.keyboard.press("Escape");
  const page = await ctx.newPage();
  await page.goto(BASE + "/s/lamaa2026?stay"); await page.waitForSelector("[data-testid=shop-header]"); await page.waitForTimeout(600);
  await page.screenshot({ path: out("carwash-shop.png") });
  await page.goto(BASE + new URL(url).pathname); await page.waitForURL(/\/t\//);
  const row = staff.locator(".staff-ticket", { hasText: "كامري بيضاء" });
  await row.getByRole("button").click();
  await page.waitForFunction(() => document.querySelector(".stages .current")?.textContent.includes("قيد العمل"), null, { timeout: 15000 });
  await page.waitForTimeout(600); await page.screenshot({ path: out("carwash-ticket.png") });
  await staff.waitForTimeout(300); await staff.screenshot({ path: out("carwash-staff.png") });
  await row.getByRole("button").click();
  await page.getByTestId("called-overlay").waitFor({ timeout: 15000 }); await page.waitForTimeout(700);
  await page.screenshot({ path: out("carwash-ready.png") });
  await ctx.close();
}

// Nursery («استلام آمن»): the family card → «أنا في الطريق» → the gate brings the child → hand-over with the code of the day.
async function nursery(browser) {
  const ctx = await newCtx(browser);
  await ctx.addInitScript(() => document.addEventListener("DOMContentLoaded", () => {
    const st = document.createElement("style"); st.textContent = ".toast,.toasts{display:none!important}"; document.head.append(st); }));
  const parent = await ctx.newPage();
  await parent.goto(BASE + "/k/demo-family-otaibi-0000000000000000"); await parent.waitForSelector(".kd-board"); await parent.waitForTimeout(800);
  await parent.screenshot({ path: out("nursery-family.png") });
  const code = await parent.locator(".kd-board").getAttribute("data-code");
  await parent.click('[data-minutes="10"]'); await parent.click('[data-action="on-way"]');
  await parent.waitForSelector('[data-request="open"]'); await parent.waitForTimeout(500);
  const gate = await ctx.newPage();
  await gate.goto(BASE + "/staff/pair#demo-staff-baraem-gate-000000000000"); await gate.waitForSelector(".kd-counts"); await gate.waitForTimeout(800);
  await gate.screenshot({ path: out("nursery-gate.png") });
  const card = gate.locator(".kd-fam", { hasText: "عائلة العتيبي" });
  await card.locator('[data-action="ready"]').click(); await gate.waitForTimeout(800);
  await parent.waitForFunction(() => document.querySelectorAll(".kd-path .st.on").length === 2, null, { timeout: 15000 }); await parent.waitForTimeout(400);
  await parent.evaluate(() => scrollTo(0, 0)); await parent.waitForTimeout(300);
  await parent.screenshot({ path: out("nursery-onway.png") });
  await card.locator('[data-action="handover"]').click(); await gate.waitForTimeout(400);
  for (const d of code.slice(0, 3)) await gate.locator(".sheet.open .keypad button", { hasText: new RegExp("^" + d + "$") }).click();
  await gate.evaluate(() => { const hs = [...document.querySelectorAll(".sheet.open h3")]; hs.find((x) => x.textContent === "الأطفال")?.scrollIntoView({ block: "start" }); });
  await gate.waitForTimeout(300); await gate.screenshot({ path: out("nursery-handover.png") });
  await gate.locator(".sheet.open .keypad button", { hasText: new RegExp("^" + code[3] + "$") }).click();
  await gate.getByRole("button", { name: "تأكيد التسليم" }).click();
  await parent.waitForFunction(() => document.querySelectorAll('.kd-tag[data-status="picked_up"]').length === 2, null, { timeout: 15000 }); await parent.waitForTimeout(600);
  await parent.evaluate(() => scrollTo(0, 0)); await parent.waitForTimeout(300);
  await parent.screenshot({ path: out("nursery-done.png") });
  const owner = await ctx.newPage();
  await owner.goto(BASE + "/owner"); await owner.click('[data-demo-login="nursery@demo.dawri.app"]'); await owner.waitForSelector(".kd-counts"); await owner.waitForTimeout(800);
  await owner.screenshot({ path: out("nursery-owner.png") });
  await owner.goto(BASE + "/owner/kids"); await owner.waitForSelector(".kd-famrow"); await owner.waitForTimeout(600);
  await owner.screenshot({ path: out("nursery-families.png") });
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  const only = process.argv[2];
  if (!only || only === "barber") await sector(browser, "barber");
  if (!only || only === "salon") await sector(browser, "salon", SALON);
  if (!only || only === "cafe") await cafe(browser);
  if (!only || only === "carwash") await carwash(browser);
  if (!only || only === "nursery") await nursery(browser);
  await browser.close();
})();
