import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

/**
 * Pad documents: Print on pad · Download PDF · Email… on a real sales order,
 * plus the Settings → Documents & pad test page. Run after `sales.spec.ts`
 * (it uses the newest sales order that has an invoice and a challan), against
 * a backend whose EMAIL_BACKEND does not send real mail.
 *
 *   ADMIN_EMAIL=… ADMIN_PASSWORD=… BASE_URL=http://127.0.0.1:3895 \
 *   ADMIN_API_URL=http://127.0.0.1:8795/api npx playwright test sales documents --workers=1
 */
const EMAIL = process.env.ADMIN_EMAIL;
const PASSWORD = process.env.ADMIN_PASSWORD;
const SHOTS = process.env.SALES_SCREENSHOT_DIR || process.env.ADMIN_SCREENSHOT_DIR;
const API = process.env.ADMIN_API_URL || "http://127.0.0.1:8001/api";

test.skip(!EMAIL || !PASSWORD || !process.env.BASE_URL, "ADMIN_EMAIL / ADMIN_PASSWORD / BASE_URL not set");
test.describe.configure({ mode: "serial" });
test.setTimeout(120_000);

type Session = { access: string; refresh: string; user: unknown };
let session: Session | null = null;

async function apiLogin(request: APIRequestContext): Promise<Session> {
  if (!session) {
    const res = await request.post(`${API}/auth/login/`, { data: { email: EMAIL, password: PASSWORD } });
    expect(res.ok(), await res.text()).toBeTruthy();
    session = await res.json();
  }
  return session!;
}

async function api<T = unknown>(request: APIRequestContext, p: string): Promise<T> {
  const s = await apiLogin(request);
  const res = await request.get(`${API}${p}`, { headers: { Authorization: `Bearer ${s.access}` } });
  expect(res.ok(), await res.text()).toBeTruthy();
  return res.json() as Promise<T>;
}

async function login(page: Page) {
  const s = await apiLogin(page.request);
  await page.addInitScript((sess) => {
    localStorage.setItem("jmn:admin:access", sess.access);
    localStorage.setItem("jmn:admin:refresh", sess.refresh);
    localStorage.setItem("jmn:admin:user", JSON.stringify(sess.user));
  }, s);
}

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
}

/**
 * "Print on pad" opens a new tab and points it at a blob: PDF. Headless
 * Chromium has no PDF viewer, so there the tab turns the PDF into a
 * download instead; a headed browser shows it. Either way it must be a PDF.
 */
async function expectPdfPopup(page: Page, click: () => Promise<void>) {
  const popupP = page.waitForEvent("popup");
  const dlP = page.context().waitForEvent("download", { timeout: 30_000 }).catch(() => null);
  await click();
  const popup = await popupP;
  const blobP = expect
    .poll(() => popup.url(), { timeout: 30_000 })
    .toMatch(/^blob:/)
    .then(() => "blob" as const, () => null);
  const first = await Promise.race([dlP, blobP]);
  if (first === "blob") {
    const head = await popup.evaluate(async () => {
      const b = await (await fetch(location.href)).arrayBuffer();
      return new TextDecoder().decode(new Uint8Array(b).slice(0, 5));
    });
    expect(head).toBe("%PDF-");
  } else {
    expect(first, "Print on pad opened neither a PDF tab nor a PDF download").not.toBeNull();
    expect(fs.readFileSync(await first!.path()).subarray(0, 5).toString()).toBe("%PDF-");
  }
  if (!popup.isClosed()) await popup.close();
}

async function expectPdfDownload(page: Page, click: () => Promise<void>, name: RegExp) {
  const dlP = page.waitForEvent("download");
  await click();
  const dl = await dlP;
  expect(dl.suggestedFilename()).toMatch(name);
  const file = await dl.path();
  expect(fs.readFileSync(file).subarray(0, 5).toString()).toBe("%PDF-");
}

type SoRow = { id: string; invoice_number: string | null };
type So = { id: string; invoice_number: string | null; challans: Array<{ id: string; number: string }> };

let so: So | null = null;

test.beforeAll(async ({ request }) => {
  const list = await api<SoRow[] | { results: SoRow[] }>(request, "/inventory/sales-orders/?page_size=50");
  const rows = Array.isArray(list) ? list : list.results;
  for (const r of rows) {
    if (!r.invoice_number) continue;
    const d = await api<So>(request, `/inventory/sales-orders/${r.id}/`);
    if (d.challans?.length) {
      so = d;
      break;
    }
  }
});

test("invoice: print on pad, download letterhead PDF, email", async ({ page }) => {
  test.skip(!so, "no sales order with an invoice and a challan — run sales.spec.ts first");
  await login(page);
  await page.goto(`/admin/sales-orders/${so!.id}`);
  const inv = so!.invoice_number!;
  await expect(page.getByText(inv).first()).toBeVisible({ timeout: 60_000 });

  await expectPdfPopup(page, () => page.getByRole("button", { name: /Print invoice on pad/ }).click());
  await expectPdfPopup(page, () => page.getByRole("button", { name: /Print invoice with pad/ }).click());
  await expectPdfDownload(
    page,
    () => page.getByRole("button", { name: /Download invoice \(PDF\)/ }).click(),
    new RegExp(`^${inv}\\.pdf$`),
  );

  await page.getByRole("button", { name: /Email invoice/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(`Attached: ${inv}.pdf`)).toBeVisible();
  // Replace whatever default recipient with a test address.
  for (const rm of await dialog.getByRole("button", { name: /^Remove / }).all()) await rm.click();
  const to = dialog.getByLabel(/^To/);
  await to.fill("buyer@example.com");
  await to.press("Enter");
  await shot(page, "doc-email-dialog");
  await dialog.getByRole("button", { name: "Send" }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });
  await expect(page.getByText(/Last sent to buyer@example\.com/)).toBeVisible({ timeout: 20_000 });
  await shot(page, "doc-invoice-sent");

  const sent = await api<Array<{ status: string; to: string[] }>>(
    page.request,
    `/inventory/documents/sent/?doc_type=invoice&id=${so!.id}`,
  );
  expect(sent[0].status).toBe("sent");
  expect(sent[0].to).toEqual(["buyer@example.com"]);
});

test("challan: print on pad and download", async ({ page }) => {
  test.skip(!so, "no sales order with a challan");
  await login(page);
  await page.goto(`/admin/sales-orders/${so!.id}`);
  const ch = so!.challans[0].number;
  const row = page.locator("li, tr, div").filter({ hasText: ch }).filter({ has: page.getByRole("button", { name: "Print on pad" }) }).last();
  await expect(row).toBeVisible({ timeout: 60_000 });
  // "with pad" must ask for the version with the pad drawn, "on pad" for the bare one.
  for (const [name, mode] of [["Print with pad", "letterhead"], ["Print on pad", "pad"]]) {
    const req = page.waitForRequest((r) => r.url().includes("challan-pdf") && r.url().includes(`mode=${mode}`));
    await expectPdfPopup(page, () => row.getByRole("button", { name }).click());
    await req;
  }
  await expectPdfDownload(page, () => row.getByRole("button", { name: /PDF/ }).click(), new RegExp(`^${ch}\\.pdf$`));
});

test("settings: pad test page and letterhead preview open", async ({ page }) => {
  await login(page);
  await page.goto("/admin/settings");
  await page.getByRole("tab", { name: "Documents & pad" }).or(page.getByRole("button", { name: "Documents & pad" })).first().click();
  await expect(page.getByText("Pad free area")).toBeVisible({ timeout: 60_000 });
  await shot(page, "doc-settings-pad");
  await expectPdfPopup(page, () => page.getByRole("button", { name: "Print pad test page" }).click());
  await expectPdfPopup(page, () => page.getByRole("button", { name: "Preview letterhead" }).click());
});

test("purchase order: print on pad and download", async ({ page }) => {
  const list = await api<Array<{ id: string; number?: string; po_number?: string }> | { results: Array<{ id: string; number?: string; po_number?: string }> }>(
    page.request,
    "/inventory/purchase-orders/?page_size=1",
  );
  const rows = Array.isArray(list) ? list : list.results;
  test.skip(!rows.length, "no purchase order — run sales.spec.ts first");
  const po = rows[0];
  const number = po.number || po.po_number || "";
  await login(page);
  await page.goto(`/admin/purchase-orders/${po.id}`);
  const pad = page.getByRole("button", { name: /Print purchase order on pad/ });
  await expect(pad).toBeVisible({ timeout: 60_000 });
  await expectPdfPopup(page, () => pad.click());
  await expectPdfDownload(
    page,
    () => page.getByRole("button", { name: /Download purchase order \(PDF\)/ }).click(),
    new RegExp(`^${number}\\.pdf$`),
  );
});
