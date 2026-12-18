import { test, expect } from "./fixtures.js";

const login = async (page) => {
  await page.goto("/admin");
  await page.click('[data-demo-login="admin@demo.dawri.app"]');
  await expect(page.locator(".kpi.hero")).toContainText("ر.س");
};

test("new features are marked «جديد» and listed on the overview", async ({ page }) => {
  await login(page);
  await expect(page.locator('[data-tab="follow"] .badge-new')).toHaveText("جديد");
  await expect(page.getByTestId("whats-new")).toContainText("العملاء المحتملون");
  await page.getByTestId("whats-new").getByRole("button", { name: /التحصيل والمديونيات/ }).click();
  await expect(page.locator('[data-follow="collect"]')).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("aging")).toBeVisible();
});

test("lead pipeline: add a lead, log a call, quote it, and it moves forward", async ({ page }) => {
  await login(page);
  await page.click('[data-tab="follow"]');
  await expect(page.getByTestId("pipeline")).toContainText("مشغل لمسة ورد");
  await page.getByTestId("new-lead").click();
  await page.fill('[data-testid="lead-name"]', "حلاق السلطان");
  await page.fill('[data-testid="lead-phone"]', "0550009999");
  await page.click('[data-action="lead-save"]');
  const card = page.locator('[data-lead="حلاق السلطان"]');
  await expect(page.locator('.pipe-col[data-stage="new"]')).toContainText("حلاق السلطان");

  await card.click();
  await page.click('.tl-kinds [data-kind="call"]');
  await page.fill('[data-testid="tl-text"]', "رد وطلب عرض سعر للباقة النمو");
  await page.click('[data-testid="tl-add"]');
  await expect(page.getByTestId("timeline")).toContainText("رد وطلب عرض سعر");
  await expect(page.getByTestId("timeline")).toContainText("المرحلة: تواصلنا");

  await page.getByTestId("lead-quote").click();
  await expect(page.getByTestId("quote-studio")).toBeVisible();
  await expect(page.getByTestId("q-customer")).toHaveValue("حلاق السلطان");
  await page.click('[data-action="q-save-send"]');
  await expect(page.getByTestId("quote-link")).toBeVisible();
  await page.locator(".sheet").getByRole("button", { name: "تم" }).click();

  await page.click('[data-tab="follow"]');
  await expect(page.locator('.pipe-col[data-stage="quote_sent"]')).toContainText("حلاق السلطان");
});

test("client file: timeline, free months and a saved discount used by the next invoice", async ({ page }) => {
  await login(page);
  await page.click('[data-tab="shops"]');
  await page.getByTestId("admin-table").locator("tr", { hasText: "حلاق الأصيل" }).getByRole("button", { name: "إدارة" }).click();
  await expect(page.getByTestId("timeline")).toBeVisible();
  await page.fill('[data-testid="tl-text"]', "يفضّل التواصل بعد العصر");
  await page.click('[data-testid="tl-add"]');
  await expect(page.getByTestId("timeline")).toContainText("يفضّل التواصل بعد العصر");

  await page.getByTestId("client-grant").click();
  await page.fill('[data-testid="grant-months"]', "2");
  await page.click('[data-action="grant-save"]');
  await expect(page.getByTestId("timeline")).toContainText("شهرين مجانية");

  await page.getByTestId("client-grant").click();
  await page.click('[data-grant="discount"]');
  await page.fill('[data-testid="grant-pct"]', "15");
  await page.click('[data-action="grant-save"]');
  await expect(page.getByTestId("timeline")).toContainText("خصم 15٪");

  await page.getByTestId("client-invoice").click();
  await expect(page.getByTestId("inv-saved-discount")).toContainText("15٪");
  await expect(page.locator("#inv-discount")).toHaveValue("15");
});

test("collection: an unpaid invoice shows up late with «ذكّره» and the reminder is logged", async ({ page, context }) => {
  await login(page);
  await page.click('[data-tab="sales"]');
  await page.click('[data-sales="invoices"]');
  await page.getByTestId("new-invoice").click();
  await page.locator("#inv-paid").uncheck();
  await page.fill("#inv-due", "2020-01-01");
  const popup = context.waitForEvent("page");
  await page.click('[data-action="inv-issue"]');
  await (await popup).close();

  await page.click('[data-tab="follow"]');
  await page.click('[data-follow="collect"]');
  const row = page.getByTestId("receivables").locator(".doc-row").first();
  await expect(row).toContainText("متأخرة");
  // demo shops have landlines: no WhatsApp number, so the message is offered to copy, and the reminder is still logged
  await row.getByTestId("remind-debt").click();
  await expect(page.locator(".sheet")).toContainText("ما فيه رقم جوال صحيح");
  await page.locator(".sheet").getByRole("button", { name: "انسخ الرسالة" }).click();
  await expect(page.getByTestId("receivables").locator(".doc-row").first()).toContainText("ذكّرته");

  await page.click('[data-follow="renew"]');
  await expect(page.getByTestId("renew-settings")).toContainText("قالب");
  await page.getByTestId("renew-auto").check();
  await page.getByTestId("renew-save").click();
  await expect(page.locator(".toast.error")).toContainText("اسم القالب المعتمد");
  await page.fill('[data-testid="renew-template"]', "renewal_reminder");
  await page.getByTestId("renew-save").click();
  await expect(page.locator(".toast").last()).toContainText("حُفظت إعدادات التذكير");
});
