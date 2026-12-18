import { test, expect, ownerLogin } from "./fixtures.js";

// «استلام آمن»: a nursery family says they are on the way, the gate brings the child out, and the hand-over needs the code of the day.
const FAMILY = "/k/demo-family-otaibi-0000000000000000";
const GATE = "/staff/pair#demo-staff-baraem-gate-000000000000";

test("parent on the way → gate ready → wrong code refused → hand-over with the code", async ({ context }) => {
  const parent = await context.newPage(), gate = await context.newPage();
  await parent.goto(FAMILY);
  await expect(parent.locator("html")).toHaveAttribute("data-sector", "kids");
  await expect(parent.locator(".kd-tag")).toHaveCount(2);
  const code = await parent.locator(".kd-board").getAttribute("data-code");
  expect(code).toMatch(/^\d{4}$/);

  await parent.click('[data-minutes="5"]');
  await parent.click('[data-action="on-way"]');
  await expect(parent.locator('[data-request="open"]')).toBeVisible();

  await gate.goto(GATE);
  await expect(gate.locator("html")).toHaveAttribute("data-sector", "kids");
  const card = gate.locator(".kd-fam", { hasText: "عائلة العتيبي" });
  await expect(card).toBeVisible();
  await card.locator('[data-action="ready"]').click();
  await expect(card.locator(".kd-sticker.s-ready")).toBeVisible();

  // the parent's page follows along
  await expect(parent.locator(".kd-path .st.on")).toHaveCount(2);

  // a wrong code: refused, nothing handed over
  await card.locator('[data-action="handover"]').click();
  const sheet = gate.locator(".sheet.open");
  const wrong = code === "1111" ? "2222" : "1111";
  for (const d of wrong) await sheet.locator(".keypad button", { hasText: new RegExp(`^${d}$`) }).click();
  await sheet.getByRole("button", { name: "تأكيد التسليم" }).click();
  await expect(sheet.locator("[role=alert]")).toContainText("رمز الاستلام غير صحيح");
  await expect(gate.locator('.kd-tile[data-status="picked_up"]')).toHaveCount(1); // only the child picked up earlier today

  for (const d of code) await sheet.locator(".keypad button", { hasText: new RegExp(`^${d}$`) }).click();
  await sheet.getByRole("button", { name: "تأكيد التسليم" }).click();
  await expect(gate.locator(".toast").last()).toContainText("تم التسليم");
  await expect(gate.locator('.kd-tile[data-status="picked_up"]')).toHaveCount(3);

  await expect(parent.locator('.kd-tag[data-status="picked_up"]')).toHaveCount(2);
  await expect(parent.locator(".kd-log")).toContainText("تم تسليم سلمان");
});

test("morning check-in at the gate shows on the family card", async ({ context }) => {
  const gate = await context.newPage(), parent = await context.newPage();
  await gate.goto(GATE);
  const lin = gate.locator(".kd-tile", { hasText: "لين" });
  await expect(lin).toHaveAttribute("data-status", "expected");
  await lin.click();
  await gate.locator('.sheet.open [data-action="check-in"]').click();
  await expect(lin).toHaveAttribute("data-status", "in_class");

  await parent.goto("/k/demo-family-mutairi-000000000000000");
  await expect(parent.locator('.kd-tag[data-status="in_class"]')).toHaveCount(1);
  await expect(parent.locator('[data-action="on-way"]')).toBeVisible();
});

test("the owner adds a family and gets its private link; the parent can add a driver", async ({ page, context }) => {
  await ownerLogin(page, "nursery@demo.dawri.app");
  await expect(page.locator("html")).toHaveAttribute("data-sector", "kids");
  await expect(page.locator('.tabbar [data-tab="kids"]')).toBeVisible();
  await expect(page.locator(".kd-counts")).toBeVisible();

  await page.click('.tabbar [data-tab="kids"]');
  await page.click('[data-action="add-family"]');
  const sheet = page.locator(".sheet.open");
  await sheet.locator("[data-family-label]").fill("عائلة السالم");
  await sheet.locator('[data-kid-name="0"]').fill("دانة");
  await sheet.locator('[data-guardian-name="0"]').fill("أم دانة");
  await sheet.locator('[data-action="save"]').click();
  const link = await page.locator(".sheet.open [data-family-link]").inputValue();
  expect(link).toMatch(/\/k\/[\w-]{20,}$/);
  await expect(page.locator(".kd-famrow", { hasText: "عائلة السالم" })).toBeVisible();

  const parent = await context.newPage();
  await parent.goto(new URL(link).pathname);
  await expect(parent.locator(".kd-hero h1")).toHaveText("عائلة السالم");
  await expect(parent.locator('.kd-tag[data-status="expected"]')).toHaveCount(1);
  await parent.click('[data-action="add-guardian"]');
  await parent.locator(".sheet.open input").fill("السائق أنور");
  await parent.locator('.sheet.open [data-action="save"]').click();
  await expect(parent.locator("[data-guardian-row]")).toHaveCount(2);
  await expect(parent.locator("[data-guardian-row]").last()).toContainText("أضفته أنت");
});

test("the nursery's public page explains safe pickup instead of a queue", async ({ page }) => {
  await page.goto("/s/baraem2026?stay");
  await expect(page.locator(".kd-hero h1")).toHaveText("روضة البراعم");
  await expect(page.locator(".kd-steps3")).toBeVisible();
  await page.goto(FAMILY);
  await expect(page.locator(".kd-tag")).toHaveCount(2);
  await page.goto("/s/baraem2026?stay");
  await expect(page.locator("[data-family-open]")).toBeVisible();
});
