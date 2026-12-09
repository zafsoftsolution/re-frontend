import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import path from "node:path";

/**
 * Purchase flow, end to end — needs a backend with the standard catalogue,
 * a default warehouse, a staff account and at least these spare parts
 * (create them in the admin or via POST /api/site/products/):
 *   - "Needle Plate for JUKI DDL-8700"  part_number B1109-012-000, alt NP-8700, sku RE-NP-8700
 *   - "Rotary Hook for JUKI DDL-5550"   part_number 110-45007,                 sku RE-HK-5550
 * Both quote-only (no public price).
 *
 *   ADMIN_EMAIL=… ADMIN_PASSWORD=… BASE_URL=http://127.0.0.1:3895 \
 *   ADMIN_API_URL=http://127.0.0.1:8795/api npx playwright test purchase
 *
 * Covers: supplier → PO draft (search by name / SKU / part number / alt part
 * number, click + Enter, line + document adjustments, inline "Create new
 * product") → submit → approve → place with supplier → receive partial, then
 * the rest (over-receipt blocked) → supplier payment → direct purchase →
 * purchase return → admin + public stock → POS sale decrements stock.
 * It never touches anything but the records it creates (unique codes).
 */
const EMAIL = process.env.ADMIN_EMAIL;
const PASSWORD = process.env.ADMIN_PASSWORD;
const SHOTS = process.env.PURCHASE_SCREENSHOT_DIR || process.env.ADMIN_SCREENSHOT_DIR;
const API = process.env.ADMIN_API_URL || "http://127.0.0.1:8001/api";

test.skip(!EMAIL || !PASSWORD || !process.env.BASE_URL, "ADMIN_EMAIL / ADMIN_PASSWORD / BASE_URL not set");
test.describe.configure({ mode: "serial" });
test.setTimeout(180_000);

const RUN = Date.now().toString(36).toUpperCase().slice(-5);
const SUPPLIER = { code: `SUP-E2E-${RUN}`, name: `E2E Parts House ${RUN}` };
const PLATE = { name: "Needle Plate for JUKI DDL-8700", sku: "RE-NP-8700", pn: "B1109-012-000", alt: "NP-8700", slug: "needle-plate-for-juki-ddl-8700" };
const HOOK = { name: "Rotary Hook for JUKI DDL-5550", sku: "RE-HK-5550", pn: "110-45007" };
const NEW_PART = { name: `E2E Feed Dog ${RUN}`, pn: `E2E-FD-${RUN}`, sku: `RE-FD-${RUN}` };

let session: { access: string; refresh: string; user: unknown } | null = null;
let poUrl = "";
let warehouseId = "";

async function apiLogin(request: APIRequestContext) {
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

/** On-hand quantity of a part (variant-less stock row) per warehouse code. */
async function stockOf(request: APIRequestContext, sku: string): Promise<Record<string, number>> {
  const data = await api<{ results: Array<{ product_sku: string; warehouse_code: string; quantity: number; color: string; size: string }> }>(
    request, `/inventory/stock-levels/?search=${encodeURIComponent(sku)}&page_size=100`,
  );
  const out: Record<string, number> = {};
  for (const r of data.results) {
    if (r.product_sku !== sku) continue;
    expect(r.color).toBe("");
    expect(r.size).toBe("");
    out[r.warehouse_code] = (out[r.warehouse_code] ?? 0) + r.quantity;
  }
  return out;
}

const total = (m: Record<string, number>) => Object.values(m).reduce((a, b) => a + b, 0);

async function searchAndPick(page: Page, query: string, expectName: string, via: "click" | "enter") {
  const box = page.getByPlaceholder(/Scan or search parts/);
  await box.fill(query);
  const row = page.getByRole("button", { name: new RegExp(expectName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) }).first();
  await expect(row).toBeVisible({ timeout: 30_000 });
  // No colour/size noise on spare parts.
  await expect(page.getByText(/\d+ colors?|\d+ sizes?/)).toHaveCount(0);
  if (via === "enter") await box.press("Enter");
  else await row.click();
  await expect(box).toHaveValue("");
}

let baseline: { plate: number; hook: number } = { plate: 0, hook: 0 };

test("a. create a supplier; the default warehouse exists", async ({ page }) => {
  await login(page);
  const wh = await api<{ results: Array<{ id: string; code: string; is_default: boolean }> }>(page.request, "/inventory/warehouses/");
  const def = wh.results.find((w) => w.is_default) ?? wh.results[0];
  expect(def, "a default warehouse").toBeTruthy();
  warehouseId = def.id;
  baseline = {
    plate: total(await stockOf(page.request, PLATE.sku)),
    hook: total(await stockOf(page.request, HOOK.sku)),
  };

  await page.goto("/admin/suppliers");
  await page.getByRole("button", { name: /New supplier/i }).click();
  await page.getByRole("textbox", { name: /^Code/ }).fill(SUPPLIER.code);
  await page.getByRole("textbox", { name: /^Display name/ }).fill(SUPPLIER.name);
  await page.getByRole("textbox", { name: /^Phone/ }).fill("01711000000");
  await shot(page, "01-supplier-form");
  await page.getByRole("button", { name: /^Create$/ }).click();
  await expect(page.getByText(SUPPLIER.name).first()).toBeVisible({ timeout: 20_000 });
  await shot(page, "02-supplier-created");
});

test("b. new PO: search by name / SKU / part number / alt number, adjust lines, create part inline, save draft", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await login(page);
  await page.goto("/admin/purchase-orders/new");
  await expect(page.getByRole("heading", { name: "New purchase order" })).toBeVisible({ timeout: 60_000 });
  await page.getByRole("combobox", { name: /^Supplier/ }).selectOption({ label: SUPPLIER.name });

  // Every search used to crash ("p.colors.length" on undefined).
  await searchAndPick(page, "Needle Plate", PLATE.name, "click");
  await searchAndPick(page, PLATE.sku, PLATE.name, "enter"); // same part → qty 2, not a new row
  await searchAndPick(page, PLATE.pn, PLATE.name, "enter");   // qty 3
  await searchAndPick(page, PLATE.alt, PLATE.name, "click");  // qty 4
  await searchAndPick(page, "11045007", HOOK.name, "enter");  // part number typed without dash
  await shot(page, "03-po-search-results-added");
  expect(errors, errors.join("\n")).toEqual([]);

  const rows = page.locator("table tbody tr");
  await expect(rows).toHaveCount(2);
  // Spare parts: no Colour / Size columns.
  await expect(page.locator("table thead th", { hasText: /^Color$/ })).toHaveCount(0);
  await expect(page.locator("table thead th", { hasText: /^Size$/ })).toHaveCount(0);

  const plateRow = rows.filter({ hasText: PLATE.name });
  const hookRow = rows.filter({ hasText: HOOK.name });
  await expect(plateRow).toContainText(PLATE.pn);
  // qty 4 → 10 ; cost 300 ; 10 % discount ; 5 % tax
  const plateNums = plateRow.locator('input[type="number"]');
  await plateNums.nth(0).fill("10");
  await plateNums.nth(1).fill("300");
  await plateNums.nth(2).fill("10");
  await plateNums.nth(3).fill("5");
  const hookNums = hookRow.locator('input[type="number"]');
  await hookNums.nth(0).fill("4");
  await hookNums.nth(1).fill("610");
  await expect(plateRow).toContainText("2835.00");
  await expect(hookRow).toContainText("2440.00");

  await page.getByLabel("Doc discount", { exact: true }).fill("50");
  await page.getByLabel("Doc tax", { exact: true }).fill("10");
  await page.getByLabel("Shipping", { exact: true }).fill("100");
  await page.getByLabel("Other", { exact: true }).fill("5");
  // 5440 − 300 − 50 + 135 + 10 + 100 + 5
  await expect(page.getByRole("complementary").filter({ hasText: "Totals" })).toContainText("5340.00");

  // Inline "Create new product".
  await page.getByRole("button", { name: /Create new product/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Part name").fill(NEW_PART.name);
  await dialog.getByLabel("Part number (OEM)").fill(NEW_PART.pn);
  await dialog.getByLabel("SKU").fill(NEW_PART.sku);
  await dialog.getByRole("spinbutton", { name: /^Price( \*)?$/ }).fill("150");
  // The product form requires a description.
  await dialog.getByRole("textbox", { name: /^Description \*/ }).fill("E2E feed dog for lockstitch machines.");
  const category = dialog.getByLabel("Category");
  if (await category.evaluate((el) => el.tagName === "SELECT")) {
    await category.selectOption({ index: 1 });
  } else {
    await category.click();
    await page.getByRole("option").first().click();
  }
  await shot(page, "04-po-create-product");
  await dialog.getByRole("button", { name: /^Create$/ }).click();
  await expect(rows.filter({ hasText: NEW_PART.name })).toHaveCount(1, { timeout: 20_000 });
  await rows.filter({ hasText: NEW_PART.name }).locator('input[type="number"]').nth(1).fill("80");
  await shot(page, "05-po-lines-totals");

  await page.getByRole("button", { name: "Save as draft" }).click();
  await expect(page).toHaveURL(/\/admin\/purchase-orders\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  poUrl = page.url();
  await expect(page.getByText(/draft/i).first()).toBeVisible();
  await expect(page.locator("table thead th", { hasText: /^Variant$/ })).toHaveCount(0);
  await shot(page, "06-po-draft");
  expect(errors, errors.join("\n")).toEqual([]);
});

test("c. submit → approve → place with supplier", async ({ page }) => {
  await login(page);
  await page.goto(poUrl);
  for (const [label, status] of [
    ["Submit for approval", /awaiting approval/i],
    ["Approve", /approved/i],
    ["Place with supplier", /ordered/i],
  ] as const) {
    await page.getByRole("button", { name: new RegExp(`^${label}`) }).first().click();
    const confirm = page.getByRole("dialog").getByRole("button", { name: new RegExp(label.split(" ")[0], "i") });
    if (await confirm.isVisible().catch(() => false)) await confirm.click();
    await expect(page.getByText(status).first()).toBeVisible({ timeout: 20_000 });
  }
  await shot(page, "07-po-ordered");
});

test("d. receive partial, then the rest; stock lands in the PO warehouse", async ({ page }) => {
  await login(page);
  await page.goto(poUrl);
  await page.getByRole("button", { name: /^Receive goods/ }).first().click();
  const plateRow = page.locator("table tbody tr").filter({ hasText: PLATE.name });
  const qty = plateRow.locator('input[type="number"]');
  // Over-receipt is not allowed on this PO: the input clamps to the remaining 10.
  await qty.fill("15");
  await expect(qty).toHaveValue("10");
  await qty.fill("6");
  for (const name of [HOOK.name, NEW_PART.name]) {
    await page.locator("table tbody tr").filter({ hasText: name }).locator('input[type="number"]').fill("0");
  }
  await shot(page, "08-receive-partial");
  await page.getByRole("button", { name: /Post receipt/ }).click();
  await expect(page.getByText(/partially received/i).first()).toBeVisible({ timeout: 20_000 });
  await expect.poll(async () => total(await stockOf(page.request, PLATE.sku))).toBe(baseline.plate + 6);

  await page.getByRole("button", { name: /^Receive goods/ }).first().click();
  // Prefilled with the remaining quantities.
  await expect(page.locator("table tbody tr").filter({ hasText: PLATE.name }).locator('input[type="number"]')).toHaveValue("4");
  await page.getByRole("button", { name: /Post receipt/ }).click();
  await expect(page.getByText(/closed/i).first()).toBeVisible({ timeout: 20_000 });
  await shot(page, "09-received-closed");
  const plate = await stockOf(page.request, PLATE.sku);
  expect(total(plate)).toBe(baseline.plate + 10);
  expect(total(await stockOf(page.request, HOOK.sku))).toBe(baseline.hook + 4);
  expect(total(await stockOf(page.request, NEW_PART.sku))).toBe(1);
  const whs = await api<{ results: Array<{ id: string; code: string }> }>(page.request, "/inventory/warehouses/");
  const code = whs.results.find((w) => w.id === warehouseId)!.code;
  expect(plate[code]).toBeGreaterThanOrEqual(10);
});

test("e. supplier invoice: record payments until paid", async ({ page }) => {
  await login(page);
  await page.goto("/admin/purchase-orders/invoices");
  const poNumber = (await (await page.request.get(poUrl.replace(/.*\/admin\/purchase-orders\//, `${API}/inventory/purchase-orders/`) + "/", {
    headers: { Authorization: `Bearer ${session!.access}` },
  })).json()).number as string;
  const row = page.getByText(poNumber).first();
  await expect(row).toBeVisible({ timeout: 30_000 });
  await row.click();
  const amount = page.getByLabel(/^Amount/);
  await amount.fill("2000");
  await page.getByRole("button", { name: /^Record payment$/ }).last().click();
  await expect(page.getByText(/partial/i).first()).toBeVisible({ timeout: 20_000 });
  await shot(page, "10-invoice-partial");
  await page.getByRole("button", { name: "Pay balance" }).click();
  await expect(amount).toHaveValue("3420.00"); // 5340 + new part 1 × 80 − 2000
  await page.getByRole("button", { name: /^Record payment$/ }).last().click();
  await expect.poll(async () =>
    (await api<{ payment_status: string }>(page.request, `/inventory/purchase-orders/${poUrl.split("/").pop()}/`)).payment_status,
  ).toBe("paid");
  await shot(page, "11-invoice-paid");
});

test("f. direct purchase (cash-and-carry) commits stock and payment in one step", async ({ page }) => {
  await login(page);
  const before = total(await stockOf(page.request, HOOK.sku));
  await page.goto("/admin/purchase-orders/new");
  await expect(page.getByRole("heading", { name: "New purchase order" })).toBeVisible({ timeout: 60_000 });
  await page.getByRole("combobox", { name: /^Supplier/ }).selectOption({ label: SUPPLIER.name });
  await page.getByText("Direct purchase", { exact: true }).locator("xpath=ancestor::section").locator('input[type="checkbox"]').check({ force: true });
  await searchAndPick(page, HOOK.pn, HOOK.name, "enter");
  const nums = page.locator("table tbody tr").first().locator('input[type="number"]');
  await nums.nth(0).fill("3");
  await nums.nth(1).fill("600");
  await page.getByRole("button", { name: "Pay full" }).click();
  await shot(page, "12-direct-purchase");
  await page.getByRole("button", { name: "Complete purchase" }).click();
  await expect(page).toHaveURL(/\/admin\/purchase-orders\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  await expect(page.getByText(/closed/i).first()).toBeVisible({ timeout: 20_000 });
  const id = page.url().split("/").pop();
  const po = await api<{ status: string; payment_status: string }>(page.request, `/inventory/purchase-orders/${id}/`);
  expect(po).toMatchObject({ status: "closed", payment_status: "paid" });
  expect(total(await stockOf(page.request, HOOK.sku))).toBe(before + 3);
  await shot(page, "13-direct-purchase-closed");
});

test("g. purchase return of a received line decreases stock", async ({ page }) => {
  await login(page);
  const before = total(await stockOf(page.request, PLATE.sku));
  await page.goto(poUrl);
  await page.getByRole("button", { name: /Return to supplier/ }).click();
  const row = page.locator("tr").filter({ hasText: PLATE.name }).last();
  await expect(row).toBeVisible();
  const pick = row.locator('input[type="checkbox"]');
  if (await pick.count()) await pick.first().check();
  else await row.click();
  await row.locator('input[type="number"]').first().fill("2");
  await shot(page, "14-purchase-return-form");
  await page.getByRole("button", { name: /^Create return/ }).click();
  await expect(page.getByText("Return created").first()).toBeVisible({ timeout: 20_000 });
  // Post it from Returns.
  await page.goto("/admin/returns");
  await page.getByRole("button", { name: /supplier|purchase/i }).first().click().catch(() => {});
  const list = await api<{ results: Array<{ id: string; status: string; purchase_order: string }> }>(
    page.request, `/inventory/purchase-returns/?page_size=50`,
  );
  const ret = list.results.find((r) => r.purchase_order === poUrl.split("/").pop() && r.status === "draft");
  expect(ret, "draft purchase return").toBeTruthy();
  const res = await page.request.post(`${API}/inventory/purchase-returns/${ret!.id}/post/`, {
    headers: { Authorization: `Bearer ${session!.access}` },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  expect(total(await stockOf(page.request, PLATE.sku))).toBe(before - 2);
  await page.reload();
  await shot(page, "15-purchase-return-posted");
});

test("h+i. admin + public stock, then a POS sale decrements it", async ({ page }) => {
  await login(page);
  const onHand = total(await stockOf(page.request, PLATE.sku));
  expect(onHand).toBeGreaterThan(0);

  await page.goto(`/admin/products?search=${encodeURIComponent(PLATE.pn)}`);
  await expect(page.getByText(PLATE.name).first()).toBeVisible({ timeout: 60_000 });
  await shot(page, "16-admin-product-stock");

  // Public part page: in stock, quote-only (no price).
  const pub = await page.request.get(`${API}/site/products/${PLATE.slug}/`);
  const pubJson = await pub.json();
  expect(pubJson.price).toBeNull();
  expect(pubJson.availability).toMatch(/in_stock|low_stock/);
  await page.goto(`/parts/${PLATE.slug}`);
  await shot(page, "17-public-part-page");

  // POS / admin order, paid in cash → stock decrements immediately.
  await page.goto("/admin/orders");
  await page.getByRole("button", { name: /New order/i }).first().click();
  await expect(page.getByRole("heading", { name: "Create order" })).toBeVisible();
  await page.getByPlaceholder("customer@example.com").fill("walkin@example.com");
  await page.getByPlaceholder(/Search part by name/).fill(PLATE.pn);
  await page.getByRole("button", { name: new RegExp(PLATE.name) }).first().click();
  // No empty Colour / Size dropdowns for a spare part.
  await expect(page.locator("select").filter({ hasText: /^Color/ })).toHaveCount(0);
  await expect(page.locator("select").filter({ hasText: /^Size/ })).toHaveCount(0);
  await page.getByLabel("Quantity").fill("2");
  await page.getByLabel("First name").first().fill("Walk-in");
  await page.getByLabel("Address line 1").first().fill("Shop 12, Islampur");
  await page.getByLabel("City").first().fill("Dhaka");
  await page.getByLabel("Payment status").selectOption("paid");
  await shot(page, "18-pos-order");
  await page.getByRole("button", { name: /^Create order$/ }).click();
  await expect.poll(async () => total(await stockOf(page.request, PLATE.sku)), { timeout: 20_000 }).toBe(onHand - 2);
  const after = await (await page.request.get(`${API}/site/products/${PLATE.slug}/`)).json();
  expect(after.available_qty).toBe(pubJson.available_qty - 2);
  await shot(page, "19-pos-order-created");
});
