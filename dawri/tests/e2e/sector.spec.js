import { test, expect } from "./fixtures.js";

// Colour by activity: barbers and restaurants keep the brand teal; cafés coffee, nurseries and kids' academies a crayon box, women's salons mauve.
const accent = (page) => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim().toUpperCase());

test("each activity gets its own colour; barbers keep the brand", async ({ page }) => {
  await page.goto("/s/aseel2026?stay");
  await page.getByTestId("shop-header").waitFor();
  expect(await page.evaluate(() => document.documentElement.dataset.sector ?? null)).toBeNull();
  const barber = await accent(page);

  await page.goto("/s/baraem2026?stay");
  await expect(page.locator("html")).toHaveAttribute("data-sector", "kids");
  const kids = await accent(page);

  await page.goto("/s/rukn2026?stay");
  await page.getByTestId("shop-header").waitFor();
  await expect(page.locator("html")).toHaveAttribute("data-sector", "cafe");
  const cafe = await accent(page);

  expect(new Set([barber, kids, cafe]).size).toBe(3);

  // leaving a shop returns to the brand colours
  await page.goto("/privacy");
  await expect(page.locator("html")).not.toHaveAttribute("data-sector", /.+/);
});

test("owner dashboard takes the shop's colour; signup turns mauve when «صالون» is chosen", async ({ page }) => {
  await page.goto("/owner");
  await page.click('[data-demo-login="cafe@demo.dawri.app"]');
  await page.waitForSelector(".tabbar");
  await expect(page.locator("html")).toHaveAttribute("data-sector", "cafe");
  await page.goto("/start?category=salon");
  await expect(page.locator("html")).toHaveAttribute("data-sector", "salon");
});

test("the staff screen takes the shop's colour", async ({ page }) => {
  await page.goto("/staff/pair#demo-staff-rukn-kitchen-000000000000");
  await expect(page.locator("html")).toHaveAttribute("data-sector", "cafe");
});
