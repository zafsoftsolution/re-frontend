import { expect, test } from "@playwright/test";

/** Supplier inquiry flow. Submits only to the backend behind BASE_URL: never run it against production. */
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");

for (const [locale, path] of [["en", "/supplier-partnership"], ["zh-cn", "/zh-cn/supplier-partnership"]] as const) {
  test(`${locale}: empty form is refused, a complete one gets a reference`, async ({ page }) => {
    test.skip(/rakibenterprise-bd\.com/.test(process.env.BASE_URL ?? ""), "never submit to production");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(path);
    const form = page.locator('main form:has(input[name="company_name"])');
    let posts = 0;
    page.on("request", (r) => {
      if (r.url().includes("/api/supplier-inquiry")) posts++;
    });
    await form.locator('button[type="submit"]').click();
    await expect(form.locator('input[name="company_name"]')).toBeFocused();
    expect(posts).toBe(0);

    await form.locator('input[name="company_name"]').fill("E2E 测试 Factory");
    await form.locator('input[name="contact_name"]').fill("Test Contact");
    await form.locator('input[name="country"]').fill("China");
    await form.locator('input[name="email"]').fill("e2e@example.com");
    await form.locator('select[name="supplier_type"]').selectOption("manufacturer");
    await form.locator('[name="product_categories"]').fill("Loopers, needle plates");
    await form.locator('input[type="file"]').setInputFiles({ name: "catalogue.pdf", mimeType: "application/pdf", buffer: PDF });
    await form.locator('button[type="submit"]').click();
    await expect(page.getByText(/SUP-[0-9A-F]{10}/).first()).toBeVisible();
    expect(posts).toBe(1);
    const [sw, cw] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
    expect(sw).toBeLessThanOrEqual(cw);
  });
}
