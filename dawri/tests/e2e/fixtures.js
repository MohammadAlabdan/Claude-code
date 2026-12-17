import { test as base, expect } from "@playwright/test";
import { mirrorCdn } from "./cdn.js";

// Every page: CDN mirror, demo timers off, and a fixed afternoon clock.
export const test = base.extend({
  context: async ({ context }, use) => {
    // Each test gets a new context, so storage starts empty; tabs inside it share the demo state.
    await context.addInitScript(() => localStorage.setItem("dawri.demo.auto", "false"));
    // Shops stop taking numbers half an hour before closing, so the suite runs at 5 pm Riyadh whatever the real hour.
    const at = new Date(); at.setUTCHours(14, 0, 0, 0);
    await context.clock.install({ time: at });
    context.on("page", (p) => mirrorCdn(p));
    await use(context);
  },
  page: async ({ page }, use) => { await mirrorCdn(page); await use(page); },
});
export { expect };

export async function ownerLogin(page, email) {
  await page.goto("/owner");
  await page.click(`[data-demo-login="${email}"]`);
  await expect(page.locator(".tabbar")).toBeVisible();
}
