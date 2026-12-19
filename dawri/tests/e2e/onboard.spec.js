import { test, expect } from "./fixtures.js";

// After signup the wording follows the activity: a nursery reads «روضتك جاهزة», never «محلك جاهز».
async function signupAndSetup(page, category, name) {
  await page.goto(`/start?category=${category}`);
  await page.fill("#auth-email", `${category}-${Date.now()}@example.com`);
  await page.fill("#auth-password", "Test-Pass-2026");
  await page.getByTestId("auth-submit").click();
  await page.getByTestId("wizard-next").click();             // activity (pre-picked)
  await page.fill("#ob-name", name);
  await page.getByTestId("wizard-next").click();             // name
  await page.getByTestId("wizard-next").click();             // services
  await page.getByTestId("wizard-next").click();             // hours
}

test("a nursery's signup speaks about the nursery, not «المحل»", async ({ page }) => {
  await page.goto("/start?category=nursery");
  await page.fill("#auth-email", `nursery-${Date.now()}@example.com`);
  await page.fill("#auth-password", "Test-Pass-2026");
  await page.getByTestId("auth-submit").click();
  await page.getByTestId("wizard-next").click();
  await expect(page.locator("h2", { hasText: "اسم الروضة والحي" })).toBeVisible();
  await page.fill("#ob-name", "روضة الاختبار");
  await page.getByTestId("wizard-next").click();
  await expect(page.getByText("استلام آمن", { exact: false }).first()).toBeVisible();
  await page.getByTestId("wizard-next").click();
  await page.getByTestId("wizard-next").click();
  await page.getByTestId("wizard-next").filter({ hasText: "جهّز روضتي" }).click();
  const done = page.getByTestId("onboard-done");
  await expect(done.getByRole("heading", { name: "روضتك جاهزة على جاي" })).toBeVisible();
  await expect(page.getByText("اربط جهاز البوابة")).toBeVisible();
  await expect(page.getByTestId("onboard-dashboard")).toContainText("لوحة الروضة");
  await expect(page.getByText("محلك جاهز")).toHaveCount(0);
});

test("a café gets its own finish words", async ({ page }) => {
  await signupAndSetup(page, "cafe", "مقهى الاختبار");
  await page.getByTestId("wizard-next").filter({ hasText: "جهّز مقهاي" }).click();
  await expect(page.getByRole("heading", { name: "مقهاك جاهز على جاي" })).toBeVisible();
  await expect(page.getByText("اربط جهاز الباريستا")).toBeVisible();
});
