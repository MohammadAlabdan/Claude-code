import { test, expect, ownerLogin } from "./fixtures.js";

// Each activity's settings show only what it uses: chairs for barbers, order types for cafés and restaurants,
// and no queue pieces at all for nurseries.
const openSettings = async (page) => { await page.goto("/owner/settings"); await page.getByTestId("create-device").waitFor(); };

test("barber settings: services and chairs, queue rules", async ({ page }) => {
  await ownerLogin(page, "barber@demo.dawri.app");
  await openSettings(page);
  await expect(page.getByRole("heading", { name: "الخدمات والكراسي" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "قواعد الطابور" })).toBeVisible();
});

test("café settings: order types, no chairs, no «book from outside» rules", async ({ page }) => {
  await ownerLogin(page, "cafe@demo.dawri.app");
  await expect(page.locator(".tabbar")).toContainText("الطلبات");
  await openSettings(page);
  await expect(page.getByRole("heading", { name: "أنواع الطلبات" })).toBeVisible();
  await expect(page.getByText("الكراسي")).toHaveCount(0);
  await expect(page.getByText("احجز دورك من برّا")).toHaveCount(0);
  await expect(page.locator("#rule-avg_ticket_value_sar")).toBeVisible();
  await expect(page.locator("#rule-return_now_threshold")).toHaveCount(0);
});

test("nursery settings: no services, chairs or queue rules", async ({ page }) => {
  await ownerLogin(page, "nursery@demo.dawri.app");
  await openSettings(page);
  for (const t of ["الكراسي", "قواعد الطابور", "احجز دورك من برّا", "سجل الطابور", "مقدّمو الخدمة"]) await expect(page.getByText(t)).toHaveCount(0);
  await expect(page.locator("#device-label")).toHaveAttribute("placeholder", /البوابة/);
});
