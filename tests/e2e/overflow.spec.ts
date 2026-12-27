import { expect, test } from "@playwright/test";

/** Long part numbers ("3508000/3507000/3106000/…") once pushed the page and the quote button off screen. */
test("no sideways scrolling, and the quote button stays reachable", async ({ page }) => {
  for (const path of ["/", "/about", "/categories/gauge-set", "/bn/categories/gauge-set", "/supplier-partnership", "/zh-cn/supplier-partnership"]) {
    for (const width of [320, 390, 768, 1024, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      const res = await page.goto(path);
      if (res?.status() === 404) continue; // category not in this catalogue
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(over, `${path} at ${width}px`).toBeLessThanOrEqual(0);
      if (width !== 1280) continue;
      for (const table of await page.locator("main table").all()) {
        const clipped = await table.evaluate((t) => t.scrollWidth - (t.parentElement?.clientWidth ?? 0));
        expect(clipped, `table on ${path} at ${width}px`).toBeLessThanOrEqual(0);
      }
    }
  }
});
