import { expect, test, type Page } from "@playwright/test";
import path from "node:path";

/** Marking our own product photos and recognising a copy. Needs a local
 *  backend and a staff account (see admin.spec.ts); saves no product. */
const EMAIL = process.env.ADMIN_EMAIL;
const PASSWORD = process.env.ADMIN_PASSWORD;
const SHOTS = process.env.ADMIN_SCREENSHOT_DIR;

test.skip(!EMAIL || !PASSWORD || !process.env.BASE_URL, "ADMIN_EMAIL / ADMIN_PASSWORD / BASE_URL not set");
test.skip(/rakibenterprise-bd\.com/.test(process.env.BASE_URL ?? ""), "never upload to production");

async function picture(page: Page): Promise<Buffer> {
  const n = Date.now() % 97;
  await page.setViewportSize({ width: 800, height: 600 });
  await page.setContent(`<body style="margin:0;background:#fff"><svg width="800" height="600">
    <rect x="${120 + n}" y="150" width="420" height="260" fill="#555"/><circle cx="${240 + n}" cy="280" r="70" fill="#eee"/>
    <rect x="${430 + n}" y="90" width="60" height="${300 + n}" fill="#222"/></svg></body>`);
  return page.screenshot({ type: "jpeg", quality: 90 });
}

test("our own photo is marked on upload and a screenshot of it is recognised", async ({ page, browser }) => {
  const original = await picture(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/admin/login");
  await page.getByLabel("Email").fill(EMAIL!);
  await page.getByLabel("Password").fill(PASSWORD!);
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/admin$/);

  await page.goto("/admin/products/new");
  const own = page.getByLabel(/This is our own photo/);
  await expect(own).toBeChecked();
  const upload = async () => {
    const [res] = await Promise.all([
      page.waitForResponse((r) => r.url().endsWith("/site/uploads/") && r.request().method() === "POST"),
      page.getByLabel("Upload file").setInputFiles({ name: "e2e-part.jpg", mimeType: "image/jpeg", buffer: original }),
    ]);
    return (await res.json()) as { url: string; protected?: boolean };
  };
  const marked = await upload();
  expect(marked.protected).toBe(true);
  const publicFile = await (await page.request.get(marked.url)).body();
  expect(publicFile.equals(original)).toBe(false);
  await expect(page.getByRole("button", { name: "Remove image 1" })).toBeAttached();
  if (SHOTS) {
    await own.locator("xpath=ancestor::section|ancestor::div[2]").last().scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(SHOTS, "photo-upload.png") });
  }

  await page.getByText(/This is our own photo/).click();
  await expect(own).not.toBeChecked();
  const plain = await upload();
  expect(plain.protected).toBeUndefined();
  expect((await (await page.request.get(plain.url)).body()).equals(original)).toBe(true);

  // Someone takes a screenshot of the marked photo on another page.
  const other = await (await browser.newContext({ viewport: { width: 700, height: 560 } })).newPage();
  await other.setContent(`<body style="margin:30px;background:#f4f5f7"><img width="600" src="data:image/jpeg;base64,${publicFile.toString("base64")}"></body>`);
  const shot = await other.screenshot();

  await page.getByRole("link", { name: "Check a photo" }).click();
  await page.getByLabel("Choose a photo to check").setInputFiles({ name: "found.png", mimeType: "image/png", buffer: shot });
  await expect(page.getByRole("status")).toContainText("This looks like your photo");
  const first = page.getByTestId("photo-matches").getByRole("listitem").first();
  await expect(first).toContainText("e2e-part.jpg");
  const [file] = await Promise.all([page.waitForEvent("download"), first.getByRole("button", { name: "Download the original" }).click()]);
  expect(file.suggestedFilename()).toBe("e2e-part.jpg");
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    // Polled: the menu takes a moment to fold after a resize.
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `photo-check-${width}.png`), fullPage: true });
  }

  await page.getByLabel("Choose a photo to check").setInputFiles({ name: "x.png", mimeType: "image/png", buffer: Buffer.from("not a photo") });
  await expect(page.getByRole("alert").filter({ hasText: "not a readable photo" })).toBeVisible();
});
