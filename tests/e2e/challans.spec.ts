import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import path from "node:path";

/**
 * Delivery challans: optional challan at booking, challans on their own page
 * (no sales order, no invoice), and linking challans and invoices both ways.
 * Needs a backend with a default warehouse, at least one product category
 * and a staff account. The supplier, part and opening stock are created
 * here with unique codes.
 *
 *   ADMIN_EMAIL=… ADMIN_PASSWORD=… BASE_URL=http://127.0.0.1:3895 \
 *   ADMIN_API_URL=http://127.0.0.1:8795/api npx playwright test challans
 *
 * Scenario: part P with 10 in stock.
 *   1. Sales order for 4 × P: challan is ON by default → INV + one posted challan of 4.
 *   2. /admin/challans/new for 3 × P → challan page, no invoice, not in the sales-order list.
 *   3. /admin/challans lists both; "Not invoiced" shows only the second; no prices.
 *   4. From the challan: make an invoice with a future date, change the date, unlink, link again.
 *   5. New challan "for an invoice already made".
 *   6. More than the recorded stock → warning, the challan still says the full quantity.
 *   7. Two challans of one customer → one invoice.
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
const CUSTOMER_C = `E2E Later Delivery ${RUN}`;
const CUSTOMER_D = `E2E Short Stock ${RUN}`;
const CUSTOMER_E = `E2E Monthly Bill ${RUN}`;

type Session = { access: string; refresh: string; user: unknown };
type Challan = {
  id: string;
  number: string;
  status: string;
  units?: number;
  invoiced?: boolean;
  invoice_number?: string | null;
  invoice_id?: string | null;
  invoice_date?: string | null;
  challan_date?: string;
  challan_only?: boolean;
  order_id?: string;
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
const orders: Record<"A" | "B", { id: string; number: string; challan: string; challanId?: string }> = {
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

const UUID = "[0-9a-f-]{36}";

const getCh = (request: APIRequestContext, id: string) =>
  api<Challan>(request, `/inventory/delivery-challans/${id}/`);

const unitsOf = (ch: Challan) => ch.items.reduce((s, i) => s + i.quantity, 0);

/** YYYY-MM-DD, `days` after the given day. */
const plusDays = (iso: string, days: number) =>
  new Date(Date.parse(iso) + days * 86_400_000).toISOString().slice(0, 10);

/** Fill the challan form (no stock split there). */
async function fillChallan(page: Page, customer: string, qty: number) {
  await page.goto("/admin/challans/new");
  await expect(page.getByRole("heading", { name: "New delivery challan" })).toBeVisible({ timeout: 60_000 });
  await page.getByLabel("Name", { exact: true }).fill(customer);
  await pickPart(page);
  await page.getByLabel(`Quantity for ${PART.name}`, { exact: true }).fill(String(qty));
}

async function challanIdFromUrl(page: Page) {
  await expect(page).toHaveURL(new RegExp(`/admin/challans/${UUID}$`), { timeout: 30_000 });
  return page.url().split("/").pop()!;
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

test("b. booking: challan is on by default and creates a posted challan; off holds the stock", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await login(page);
  await page.goto("/admin/sales-orders/new");
  await expect(page.getByRole("heading", { name: "New sales order" })).toBeVisible({ timeout: 60_000 });
  await bookFromForm(page, CUSTOMER_A, 4);

  await expect(page.getByRole("checkbox", { name: /Issue invoice now/ })).toBeChecked();
  const challanBox = page.getByRole("checkbox", { name: /Create delivery challan now/ });
  await expect(challanBox).toBeChecked();
  await challanBox.uncheck();
  await expect(page.getByText(/stock is held for this order/)).toBeVisible();
  await expect(page.getByLabel(/^Invoice date/)).toBeVisible();
  await challanBox.check();
  await expect(page.getByLabel("Challan date")).toBeVisible();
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

test("c. challan only: opens the challan, not a sales order; no invoice, no prices", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await login(page);
  // The old link still works.
  await page.goto("/admin/sales-orders/new?type=challan");
  await expect(page).toHaveURL(/\/admin\/challans\/new$/, { timeout: 60_000 });
  await fillChallan(page, CUSTOMER_B, 3);
  await expect(page.getByRole("radio", { name: /No invoice \(challan only\)/ })).toBeChecked();
  await expect(page.getByText("Payment method")).toHaveCount(0);
  await expect(page.getByRole("columnheader", { name: /Unit price|Total|Disc|Tax/ })).toHaveCount(0);
  await expect(page.getByLabel(/^Unit price for /)).toHaveCount(0);
  const aside = page.locator("aside").filter({ hasText: "Total units" });
  await expect(aside).not.toContainText(/Grand total|Subtotal|BDT|Est\. cost|margin/i);
  await expect(page.getByTestId("stock-warning")).toHaveCount(0);

  // Prices and invoice dates appear only when the invoice is made too.
  await page.getByRole("radio", { name: /Make the invoice too/ }).check();
  await expect(page.getByLabel(`Unit price for ${PART.name}`)).toBeVisible();
  await expect(page.getByLabel(/^Invoice date/)).toBeVisible();
  await page.getByRole("radio", { name: /No invoice \(challan only\)/ }).check();
  await page.getByLabel("Delivered to").fill("Gate 2");
  await shot(page, "ch-02-new-challan");
  await expectPhoneFits(page, "ch-02-new-challan-phone");

  await page.getByRole("button", { name: /^Create challan$/ }).click();
  const chId = await challanIdFromUrl(page);
  const ch = await getCh(page.request, chId);
  expect(ch).toMatchObject({ status: "posted", challan_only: true, invoiced: false, invoice_id: null, delivered_to: "Gate 2" });
  expect(unitsOf(ch)).toBe(3);
  expectNoPrices(ch);
  orders.B = { id: ch.order_id!, number: String(ch.order_number), challan: ch.number, challanId: chId };

  await expect(page.getByRole("heading", { name: ch.number })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: /Print challan on pad/ })).toBeVisible();
  await expect(page.getByTestId("invoice-panel")).toContainText("This challan has no invoice");
  await expect(page.getByRole("button", { name: /Print invoice/ })).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText(/BDT|750\.00/);
  await shot(page, "ch-03-challan-page");
  await expectPhoneFits(page, "ch-03-challan-page-phone");

  // Not a sales order.
  const list = await api<{ results: SalesOrder[] }>(page.request, `/inventory/sales-orders/?search=${orders.B.number}`);
  expect(list.results).toHaveLength(0);
  await page.goto(`/admin/sales-orders/${orders.B.id}`);
  await expect(page.getByTestId("challan-only-banner")).toContainText(ch.number, { timeout: 60_000 });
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
  // Every column, print icons included, must fit a normal laptop screen.
  expect(await table.evaluate((t) => t.scrollWidth - t.parentElement!.clientWidth)).toBeLessThanOrEqual(1);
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

  // Row click opens the challan itself; an invoiced row can print both papers.
  await expect(rowA.getByRole("button", { name: /^Print invoice INV-.+ on pad$/ })).toBeVisible();
  await expect(rowA.getByRole("button", { name: `Print challan ${orders.A.challan} on pad` })).toBeVisible();
  await expect(rowA.getByRole("button", { name: /^Print invoice INV-.+ with pad$/ })).toBeVisible();
  await expect(rowA.getByRole("button", { name: `Print challan ${orders.A.challan} with pad` })).toBeVisible();
  await rowB.getByText(CUSTOMER_B).click();
  await expect(page).toHaveURL(new RegExp(`/admin/challans/${orders.B.challanId}$`), { timeout: 30_000 });
  expect(errors, errors.join("\n")).toEqual([]);
});

test("e. invoice from the challan: future date, change it, unlink, link again", async ({ page }) => {
  await login(page);
  const chId = orders.B.challanId!;
  await page.goto(`/admin/challans/${chId}`);
  const panel = page.getByTestId("invoice-panel");
  await panel.getByRole("button", { name: /Create invoice/ }).click({ timeout: 60_000 });
  let dialog = page.getByRole("dialog", { name: "Create invoice" });
  await expect(dialog.getByLabel(`Unit price for ${PART.name}`)).toHaveValue(PART.price, { timeout: 20_000 });
  const before = await getCh(page.request, chId);
  const future = plusDays(before.challan_date!, 15);
  await dialog.getByLabel("Invoice date").fill(future);
  await expect(dialog.getByLabel("Due date")).toHaveValue(future); // walk-in: no credit days
  await dialog.getByLabel(`Unit price for ${PART.name}`).fill("800");
  await expect(dialog.getByTestId("invoice-total")).toContainText("2,400.00");
  await shot(page, "ch-06-create-invoice");
  await expectPhoneFits(page, "ch-06-create-invoice-phone");
  await dialog.getByRole("button", { name: "Create invoice" }).click();
  await expect(dialog).toBeHidden({ timeout: 20_000 });

  let ch = await getCh(page.request, chId);
  expect(ch.invoice_number).toMatch(/^INV-/);
  expect(ch).toMatchObject({ invoice_date: future, challan_date: before.challan_date });
  const invoiceNo = ch.invoice_number!;
  await expect(panel).toContainText(invoiceNo);
  await expect(panel.getByRole("button", { name: /Print invoice on pad/ })).toBeVisible();
  await expect(panel.getByRole("link", { name: "Open invoice" })).toBeVisible();
  await shot(page, "ch-07-challan-with-invoice");
  await expectPhoneFits(page, "ch-07-challan-with-invoice-phone");

  await panel.getByRole("button", { name: /Change dates/ }).click();
  dialog = page.getByRole("dialog", { name: "Change invoice dates" });
  await dialog.getByLabel("Invoice date").fill(plusDays(future, 5));
  await dialog.getByRole("button", { name: "Save dates" }).click();
  await expect(dialog).toBeHidden({ timeout: 20_000 });
  expect((await getCh(page.request, chId)).invoice_date).toBe(plusDays(future, 5));

  await panel.getByRole("button", { name: /Unlink/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Unlink" }).click();
  await expect(panel).toContainText("This challan has no invoice", { timeout: 20_000 });
  expect((await getCh(page.request, chId)).invoice_id).toBeNull();

  await panel.getByRole("button", { name: /Link to an existing invoice/ }).click();
  dialog = page.getByRole("dialog", { name: "Link to an existing invoice" });
  await dialog.getByRole("radio", { name: new RegExp(invoiceNo) }).check({ timeout: 20_000 });
  await shot(page, "ch-08-link-invoice");
  await dialog.getByRole("button", { name: "Link invoice" }).click();
  await expect(panel).toContainText(invoiceNo, { timeout: 20_000 });
  ch = await getCh(page.request, chId);
  expect(ch.invoice_number).toBe(invoiceNo);
  expect(unitsOf(ch)).toBe(3);
});

test("f. challan date, receiver and notes can be changed", async ({ page }) => {
  await login(page);
  const chId = orders.B.challanId!;
  await page.goto(`/admin/challans/${chId}`);
  const date = page.getByLabel("Challan date");
  await expect(date).toBeVisible({ timeout: 60_000 });
  const day = plusDays(await date.inputValue(), -2);
  await date.fill(day);
  await page.getByLabel("Notes").fill("Two boxes");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Challan saved")).toBeVisible({ timeout: 20_000 });
  expect(await getCh(page.request, chId)).toMatchObject({ challan_date: day, notes: "Two boxes" });
});

test("g. new challan for an invoice already made", async ({ page }) => {
  await login(page);
  const so = await apiPost<SalesOrder>(page.request, "/inventory/sales-orders/", {
    customer_name: CUSTOMER_C, issue_invoice: true,
    items: [{ product: productId, quantity: 2, unit_price: PART.price }],
  });
  await page.goto("/admin/challans/new");
  await page.getByRole("radio", { name: /For an invoice already made/ }).check({ timeout: 60_000 });
  await page.getByLabel("Search invoices to deliver").fill(so.invoice_number!);
  await page.getByRole("button", { name: new RegExp(so.invoice_number!) }).click({ timeout: 20_000 });
  const qty = page.getByLabel(`Deliver now: ${PART.name}`, { exact: true });
  await expect(qty).toHaveValue("2");
  await qty.fill("1");
  await shot(page, "ch-09-for-invoice");
  await expectPhoneFits(page, "ch-09-for-invoice-phone");
  await page.getByRole("button", { name: /^Create challan$/ }).click();
  const ch = await getCh(page.request, await challanIdFromUrl(page));
  expect(ch).toMatchObject({ invoice_number: so.invoice_number, invoice_id: so.id, pending_units: 1 });
  expect(unitsOf(ch)).toBe(1);
  await expect(page.getByText(/1 more unit on this booking not delivered yet/)).toBeVisible({ timeout: 30_000 });
});

test("h. more than the recorded stock: warned, the challan keeps the full quantity", async ({ page }) => {
  await login(page);
  await fillChallan(page, CUSTOMER_D, 40);
  const warning = page.getByTestId("stock-warning");
  await expect(warning).toContainText(/System shows \d+ in stock\. The challan will still say 40/);
  const only = warning.getByRole("checkbox", { name: /Only put what.s in stock on the challan/ });
  await only.check();
  await expect(warning).toContainText(/of 40 units go on this challan/);
  await only.uncheck();
  await shot(page, "ch-10-short-stock");
  await page.getByRole("button", { name: /^Create challan$/ }).click();
  const ch = await getCh(page.request, await challanIdFromUrl(page));
  expect(unitsOf(ch)).toBe(40);
});

test("i. two challans of one customer go on one invoice", async ({ page }) => {
  await login(page);
  const numbers: string[] = [];
  for (const quantity of [1, 2]) {
    const so = await apiPost<SalesOrder>(page.request, "/inventory/sales-orders/", {
      customer_name: CUSTOMER_E, challan_only: true, create_challan: true, deliver_full: true,
      items: [{ product: productId, quantity, unit_price: PART.price }],
    });
    numbers.push(so.challans[0].number);
  }
  await page.goto("/admin/challans");
  await page.getByLabel("Search challans").fill(RUN, { timeout: 60_000 });
  const table = page.getByTestId("challans-table");
  for (const no of numbers) await table.getByLabel(`Select ${no}`).check({ timeout: 20_000 });
  // Another customer's challan can't join.
  await expect(
    table.getByTestId("challan-row").filter({ hasText: CUSTOMER_D }).getByRole("checkbox"),
  ).toBeDisabled();
  await expect(page.getByTestId("challan-selection")).toContainText("2 challans selected");
  await shot(page, "ch-11-select-two");
  await page.getByRole("button", { name: "Make one invoice" }).click();
  const dialog = page.getByRole("dialog", { name: "One invoice for 2 challans" });
  await expect(dialog.getByTestId("invoice-total")).toContainText("2,250.00", { timeout: 20_000 });
  await shot(page, "ch-12-one-invoice");
  await dialog.getByRole("button", { name: "Create invoice" }).click();
  await expect(dialog).toBeHidden({ timeout: 20_000 });

  const rows = await api<{ results: Challan[] }>(
    page.request,
    `/inventory/delivery-challans/?search=${encodeURIComponent(CUSTOMER_E)}&page_size=50`,
  );
  expect(rows.results.map((c) => c.number).sort()).toEqual([...numbers].sort());
  expect(new Set(rows.results.map((c) => c.invoice_number)).size).toBe(1);
  expect(rows.results[0].invoice_number).toMatch(/^INV-/);
});

test("j. linking a part-delivered challan asks before dropping the rest", async ({ page }) => {
  await login(page);
  const name = `E2E Part Sent ${RUN}`;
  const line = { line_type: "free_text", product_name: `E2E Bolt ${RUN}`, unit_price: "10" };
  const inv = await apiPost<SalesOrder>(page.request, "/inventory/sales-orders/", {
    customer_name: name, issue_invoice: true, items: [{ ...line, quantity: 5 }],
  });
  const so = await apiPost<SalesOrder>(page.request, "/inventory/sales-orders/", {
    customer_name: name, challan_only: true, deliver_full: true, items: [{ ...line, quantity: 2 }],
  });
  // Three more were booked with the challan but never sent.
  await apiPost(page.request, `/inventory/sales-orders/${so.id}/lines/`, { ...line, quantity: 3 });
  const ch = so.challans[0];
  await page.goto(`/admin/challans/${ch.id}`);
  await page.getByTestId("invoice-panel").getByRole("button", { name: /Link to an existing invoice/ })
    .click({ timeout: 60_000 });
  const dialog = page.getByRole("dialog", { name: "Link to an existing invoice" });
  await dialog.getByText(inv.invoice_number!).click({ timeout: 20_000 });
  await dialog.getByRole("button", { name: "Link invoice" }).click();
  await expect(dialog.getByRole("alert")).toContainText("3 unit(s) booked");
  await shot(page, "ch-13-link-drops-rest");
  await dialog.getByRole("button", { name: "Link and drop the rest" }).click();
  await expect(dialog).toBeHidden({ timeout: 20_000 });
  expect((await getCh(page.request, ch.id)).invoice_number).toBe(inv.invoice_number);
});
