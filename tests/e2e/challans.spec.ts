import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import path from "node:path";

/**
 * Delivery challans: auto challan at booking, challan-only orders (no
 * invoice), the /admin/challans register and its "not invoiced" filter.
 * Needs a backend with a default warehouse, at least one product category
 * and a staff account. The supplier, part and opening stock are created
 * here with unique codes.
 *
 *   ADMIN_EMAIL=… ADMIN_PASSWORD=… BASE_URL=http://127.0.0.1:3895 \
 *   ADMIN_API_URL=http://127.0.0.1:8795/api npx playwright test challans
 *
 * Scenario: part P with 10 in stock.
 *   1. Sales order for 4 × P, invoice ON + challan ON → INV + one posted challan of 4.
 *   2. Challan-only order (?type=challan) for 3 × P → no invoice, one posted challan of 3.
 *   3. /admin/challans lists both; "Not invoiced" shows only the second; no prices.
 *   4. Issue the invoice on the challan-only order afterwards.
 */
const EMAIL = process.env.ADMIN_EMAIL;
const PASSWORD = process.env.ADMIN_PASSWORD;
const SHOTS = process.env.SALES_SCREENSHOT_DIR || process.env.ADMIN_SCREENSHOT_DIR;
const API = process.env.ADMIN_API_URL || "http://127.0.0.1:8001/api";

test.skip(!EMAIL || !PASSWORD || !process.env.BASE_URL, "ADMIN_EMAIL / ADMIN_PASSWORD / BASE_URL not set");
test.describe.configure({ mode: "serial" });
test.setTimeout(150_000);

const RUN = Date.now().toString(36).toUpperCase().slice(-5);
const SUPPLIER = { code: `SUP-CH-${RUN}`, name: `E2E Challan Supplier ${RUN}` };
const PART = { name: `E2E Feed Dog ${RUN}`, pn: `E2E-FD-${RUN}`, sku: `RE-FD-${RUN}`, price: "750.00", cost: "400.00" };
const CUSTOMER_A = `E2E Invoiced Knit ${RUN}`;
const CUSTOMER_B = `E2E Challan Only Knit ${RUN}`;

type Session = { access: string; refresh: string; user: unknown };
type Challan = {
  id: string;
  number: string;
  status: string;
  units?: number;
  invoiced?: boolean;
  invoice_number?: string | null;
  items: Array<{ quantity: number } & Record<string, unknown>>;
} & Record<string, unknown>;
type SalesOrder = {
  id: string;
  order_number: string;
  invoice_number: string | null;
  items: Array<{ qty_held: number; qty_delivered: number; quantity: number }>;
  challans: Challan[];
};

let session: Session | null = null;
let warehouseId = "";
let supplierId = "";
let productId = "";
const orders: Record<"A" | "B", { id: string; number: string; challan: string }> = {
  A: { id: "", number: "", challan: "" },
  B: { id: "", number: "", challan: "" },
};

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

async function apiPost<T = unknown>(request: APIRequestContext, p: string, data: unknown): Promise<T> {
  const s = await apiLogin(request);
  const res = await request.post(`${API}${p}`, { data, headers: { Authorization: `Bearer ${s.access}` } });
  expect(res.ok(), `${p}: ${await res.text()}`).toBeTruthy();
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

/** Nothing may overflow a 390px phone viewport horizontally. */
async function expectPhoneFits(page: Page, name: string) {
  const before = page.viewportSize();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(600);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, "page is wider than a 390px phone").toBeLessThanOrEqual(1);
  await shot(page, name);
  if (before) await page.setViewportSize(before);
}

const getSo = (request: APIRequestContext, id: string) =>
  api<SalesOrder>(request, `/inventory/sales-orders/${id}/`);

const PRICE_KEYS = ["unit_price", "price", "total", "amount", "subtotal", "line_total"];

/** A challan payload never carries money. */
function expectNoPrices(ch: Challan) {
  for (const k of PRICE_KEYS) expect(ch, `challan has "${k}"`).not.toHaveProperty(k);
  for (const it of ch.items) for (const k of PRICE_KEYS) expect(it, `challan item has "${k}"`).not.toHaveProperty(k);
}

async function pickPart(page: Page) {
  const box = page.getByPlaceholder(/Scan or search parts/);
  await box.fill(PART.pn);
  const opt = page.getByRole("button", { name: new RegExp(PART.name) }).first();
  await expect(opt).toBeVisible({ timeout: 30_000 });
  await opt.click();
  await expect(box).toHaveValue("");
}

async function bookFromForm(page: Page, customer: string, qty: number) {
  await page.getByLabel("Name", { exact: true }).fill(customer);
  await pickPart(page);
  await page.getByLabel(`Quantity for ${PART.name}`, { exact: true }).fill(String(qty));
  const row = page.locator("tbody tr").filter({ hasText: PART.name }).first();
  await expect(row.getByLabel("From stock", { exact: true })).toHaveValue(String(qty));
}

test("a. seed: supplier and a part with 10 in stock", async ({ page }) => {
  const req = page.request;
  const wh = await api<{ results: Array<{ id: string; is_default: boolean }> }>(req, "/inventory/warehouses/");
  const def = wh.results.find((w) => w.is_default) ?? wh.results[0];
  expect(def, "a default warehouse").toBeTruthy();
  warehouseId = def.id;

  const sup = await apiPost<{ id: string }>(req, "/inventory/suppliers/", {
    code: SUPPLIER.code, name: SUPPLIER.name, phone: "01711000002", status: "active",
  });
  supplierId = sup.id;

  const cats = await api<{ results: Array<{ id: string }> }>(req, "/site/categories/?page_size=100");
  expect(cats.results.length, "a product category").toBeGreaterThan(0);
  const prod = await apiPost<{ id: string }>(req, "/site/products/", {
    name: PART.name, part_number: PART.pn, sku: PART.sku, category: cats.results[0].id,
    price: PART.price, cost_price: PART.cost, status: "active", currency: "BDT", sales_mode: "quote_only",
    short_description: "E2E challan part.", description: "E2E challan part.", images: [],
  });
  productId = prod.id;

  await apiPost(req, "/inventory/purchase-orders/direct/", {
    supplier: supplierId, warehouse: warehouseId,
    items: [{ product: productId, ordered_quantity: 10, unit_cost: PART.cost }],
  });
});

test("b. booking with the challan toggle ON creates a posted challan", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await login(page);
  await page.goto("/admin/sales-orders/new");
  await expect(page.getByRole("heading", { name: "New sales order" })).toBeVisible({ timeout: 60_000 });
  await bookFromForm(page, CUSTOMER_A, 4);

  await expect(page.getByRole("checkbox", { name: /Issue invoice now/ })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: /Create delivery challan now/ })).toBeChecked();
  await expect(page.getByText(/Delivers everything in stock right away/)).toBeVisible();
  await shot(page, "ch-01-new-order-toggles");

  await page.getByRole("button", { name: /^Create sales order$/ }).click();
  await expect(page).toHaveURL(/\/admin\/sales-orders\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  await expect(page.getByText(/Challan DC-.+ created — 4 unit\(s\) delivered/)).toBeVisible({ timeout: 20_000 });

  const id = page.url().split("/").pop()!;
  const so = await getSo(page.request, id);
  expect(so.invoice_number).toMatch(/^INV-/);
  expect(so.challans).toHaveLength(1);
  const ch = so.challans[0];
  expect(ch.status).toBe("posted");
  expect(ch.items.reduce((s, i) => s + i.quantity, 0)).toBe(4);
  expectNoPrices(ch);
  orders.A = { id, number: so.order_number, challan: ch.number };

  // Invoice card lists the challan as a chip; the challan row says which invoice.
  const chips = page.getByTestId("order-challan-chips");
  await expect(chips.getByRole("link", { name: ch.number })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(`#challan-${ch.id}`)).toContainText(`Invoice ${so.invoice_number}`);
  await expect(page.getByTestId("challan-only-notice")).toHaveCount(0);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("c. challan-only order: no invoice, challan exists", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await login(page);
  await page.goto("/admin/sales-orders/new?type=challan");
  await expect(page.getByRole("heading", { name: "New delivery challan" })).toBeVisible({ timeout: 60_000 });
  // A challan is quantities only: no invoice toggle, payment, prices or totals.
  await expect(page.getByRole("checkbox", { name: /Issue invoice now/ })).toHaveCount(0);
  await expect(page.getByText("Payment method")).toHaveCount(0);
  await bookFromForm(page, CUSTOMER_B, 3);
  await expect(page.getByRole("columnheader", { name: /Unit price|Total|Disc|Tax/ })).toHaveCount(0);
  await expect(page.getByLabel(/^Unit price for /)).toHaveCount(0);
  const aside = page.locator("aside").filter({ hasText: "Total units" });
  await expect(aside).toContainText("Delivery challan");
  await expect(aside).not.toContainText(/Grand total|Subtotal|BDT|Est\. cost|margin/i);
  await shot(page, "ch-02-new-challan-only");

  await page.getByRole("button", { name: /^Create challan$/ }).click();
  await expect(page).toHaveURL(/\/admin\/sales-orders\/[0-9a-f-]{36}$/, { timeout: 30_000 });

  const id = page.url().split("/").pop()!;
  const so = await getSo(page.request, id);
  expect(so.invoice_number).toBeNull();
  expect(so.challans).toHaveLength(1);
  const ch = so.challans[0];
  expect(ch.status).toBe("posted");
  expect(ch.items.reduce((s, i) => s + i.quantity, 0)).toBe(3);
  expectNoPrices(ch);
  orders.B = { id, number: so.order_number, challan: ch.number };

  await expect(page.getByTestId("challan-only-notice")).toContainText("Challan only — not invoiced yet");
  await expect(page.locator(`#challan-${ch.id}`)).toContainText(/Not invoiced/i);
  await shot(page, "ch-03-challan-only-detail");
  expect(errors, errors.join("\n")).toEqual([]);
});

test("d. /admin/challans lists both; the not-invoiced filter works; no prices", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await login(page);

  // API: the register's filters.
  const all = await api<{ results: Challan[] }>(page.request, `/inventory/delivery-challans/?search=${RUN}&page_size=50`);
  const numbers = all.results.map((c) => c.number);
  expect(numbers).toEqual(expect.arrayContaining([orders.A.challan, orders.B.challan]));
  all.results.forEach(expectNoPrices);
  const notInv = await api<{ results: Challan[] }>(
    page.request,
    `/inventory/delivery-challans/?search=${RUN}&invoiced=no&page_size=50`,
  );
  expect(notInv.results.map((c) => c.number)).toEqual([orders.B.challan]);

  // UI.
  await page.goto("/admin/challans");
  await expect(page.getByRole("heading", { name: "Delivery challans" })).toBeVisible({ timeout: 60_000 });
  await page.getByLabel("Search challans").fill(RUN);
  const table = page.getByTestId("challans-table");
  const rowA = table.getByTestId("challan-row").filter({ hasText: orders.A.challan });
  const rowB = table.getByTestId("challan-row").filter({ hasText: orders.B.challan });
  await expect(rowA).toBeVisible({ timeout: 20_000 });
  await expect(rowB).toBeVisible();
  await expect(rowA).toContainText(/INV-/);
  await expect(rowB).toContainText(/Not invoiced/i);
  await expect(rowA).toContainText(CUSTOMER_A);
  await expect(table).not.toContainText("BDT");
  await expect(table).not.toContainText(PART.price);
  await shot(page, "ch-04-register");

  await page.getByLabel("Filter by invoice").selectOption("no");
  await expect(rowA).toHaveCount(0, { timeout: 20_000 });
  await expect(rowB).toBeVisible();
  await expect(table).not.toContainText("BDT");

  await page.getByLabel("Filter by invoice").selectOption("yes");
  await expect(rowB).toHaveCount(0, { timeout: 20_000 });
  await expect(rowA).toBeVisible();

  await page.getByLabel("Filter by invoice").selectOption("all");
  await expect(rowB).toBeVisible({ timeout: 20_000 });
  await expectPhoneFits(page, "ch-05-register-phone");

  // Row click opens the order at its challans section.
  await rowB.getByText(CUSTOMER_B).click();
  await expect(page).toHaveURL(new RegExp(`/admin/sales-orders/${orders.B.id}#challans$`), { timeout: 30_000 });
  await expect(page.locator("#challans")).toBeVisible({ timeout: 30_000 });
  expect(errors, errors.join("\n")).toEqual([]);
});

test("e. issue the invoice on the challan-only order afterwards", async ({ page }) => {
  await login(page);
  await page.goto(`/admin/sales-orders/${orders.B.id}`);
  await expect(page.getByRole("heading", { name: orders.B.number })).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: /Issue invoice/ }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Issue invoice" }).click();
  await expect(page.getByTestId("challan-only-notice")).toHaveCount(0, { timeout: 20_000 });

  const so = await getSo(page.request, orders.B.id);
  expect(so.invoice_number).toMatch(/^INV-/);
  expect(so.challans).toHaveLength(1);
  await expect(page.locator(`#challan-${so.challans[0].id}`)).toContainText(`Invoice ${so.invoice_number}`);

  const notInv = await api<{ results: Challan[] }>(
    page.request,
    `/inventory/delivery-challans/?search=${RUN}&invoiced=no&page_size=50`,
  );
  expect(notInv.results).toHaveLength(0);
});
