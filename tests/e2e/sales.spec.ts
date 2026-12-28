import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import path from "node:path";

/**
 * Sales order → sourcing → purchase → delivery, end to end. Needs a backend
 * with a default warehouse, at least one product category and a staff
 * account. Everything else (supplier, two parts, opening stock) is created
 * here with unique codes, so the run never touches other records.
 *
 *   ADMIN_EMAIL=… ADMIN_PASSWORD=… BASE_URL=http://127.0.0.1:3895 \
 *   ADMIN_API_URL=http://127.0.0.1:8795/api npx playwright test sales
 *
 * Scenario: customer orders 100 of part A (80 in stock → held, 20 to source),
 * 5 of part B (none in stock) and 3 of a part not in the catalogue. Invoice
 * issued at booking. Supplier + est. cost set on a line, one PO raised for the
 * unsourced lines, PO submitted → approved → placed → received, then two
 * delivery challans (80, then the rest). Stock overview and the sourcing
 * queue are checked along the way.
 */
const EMAIL = process.env.ADMIN_EMAIL;
const PASSWORD = process.env.ADMIN_PASSWORD;
const SHOTS = process.env.SALES_SCREENSHOT_DIR || process.env.ADMIN_SCREENSHOT_DIR;
const API = process.env.ADMIN_API_URL || "http://127.0.0.1:8001/api";

test.skip(!EMAIL || !PASSWORD || !process.env.BASE_URL, "ADMIN_EMAIL / ADMIN_PASSWORD / BASE_URL not set");
test.describe.configure({ mode: "serial" });
test.setTimeout(180_000);

const RUN = Date.now().toString(36).toUpperCase().slice(-5);
const SUPPLIER = { code: `SUP-SO-${RUN}`, name: `E2E Sourcing House ${RUN}` };
const PART_A = { name: `E2E Presser Foot ${RUN}`, pn: `E2E-PF-${RUN}`, sku: `RE-PF-${RUN}`, price: "500.00", cost: "300.00" };
const PART_B = { name: `E2E Looper ${RUN}`, pn: `E2E-LP-${RUN}`, sku: `RE-LP-${RUN}`, price: "1200.00", cost: "800.00" };
const FREE = { name: "Bobbin case XYZ", price: "250" };
const CUSTOMER = "Test Garments Ltd";

let session: { access: string; refresh: string; user: unknown } | null = null;
let warehouseId = "";
let supplierId = "";
const productIds: Record<"A" | "B", string> = { A: "", B: "" };
let soId = "";
let soNumber = "";
let poId = "";
let poNumber = "";

type Line = {
  id: string;
  line_type: string;
  product: { id: string; name: string } | null;
  product_name: string;
  quantity: number;
  qty_allocated: number;
  qty_delivered: number;
  qty_held: number;
  qty_need: number;
  qty_to_source: number;
  qty_sourced_on_po: number;
  qty_unsourced: number;
  preferred_supplier: { id: string; name: string } | null;
  estimated_unit_cost: string | null;
  issues: string[];
  sourcing_lines: Array<{ po_id: string; po_number: string; ordered_quantity: number; received_quantity: number }>;
};
type SalesOrder = {
  id: string;
  order_number: string;
  invoice_number: string | null;
  invoice_date: string | null;
  due_date: string | null;
  locked: boolean;
  fulfilment_status: string;
  status: string;
  items: Line[];
  challans: Array<{ number: string; status: string }>;
};
type OverviewRow = { product_id: string; on_hand: number; reserved: number; available: number; incoming: number; waiting: number };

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

/** Full-page screenshot at phone width (390px); restores the viewport. */
async function phoneShot(page: Page, name: string) {
  const before = page.viewportSize();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(600);
  // Nothing may overflow the phone viewport horizontally.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, "page is wider than a 390px phone").toBeLessThanOrEqual(1);
  await shot(page, name);
  if (before) await page.setViewportSize(before);
}

const getSo = (request: APIRequestContext) => api<SalesOrder>(request, `/inventory/sales-orders/${soId}/`);
const lineOf = (so: SalesOrder, key: "A" | "B" | "FREE") =>
  so.items.find((l) => (key === "FREE" ? l.line_type === "free_text" : l.product?.id === productIds[key]))!;

async function overview(request: APIRequestContext, key: "A" | "B"): Promise<OverviewRow> {
  const sku = key === "A" ? PART_A.sku : PART_B.sku;
  const data = await api<{ results: OverviewRow[] }>(request, `/inventory/stock-overview/?search=${encodeURIComponent(sku)}&page_size=500`);
  const row = data.results.find((r) => r.product_id === productIds[key]);
  return row ?? { product_id: productIds[key], on_hand: 0, reserved: 0, available: 0, incoming: 0, waiting: 0 };
}

/** The stock-overview page shows these numbers for a part. */
async function expectOverviewRow(page: Page, name: string, n: { on_hand: number; held: number; available: number }) {
  await page.goto("/admin/stock/overview");
  await expect(page.getByRole("heading", { name: "Stock overview" })).toBeVisible({ timeout: 60_000 });
  await page.getByPlaceholder(/Search by part name/).fill(name);
  const row = page.locator("tbody tr").filter({ hasText: name });
  await expect(row).toHaveCount(1, { timeout: 20_000 });
  const cells = row.locator("td");
  await expect(cells.nth(1)).toHaveText(String(n.on_hand));
  await expect(cells.nth(2)).toHaveText(String(n.held));
  await expect(cells.nth(3)).toHaveText(String(n.available));
}

/** The lines table shows every column at desktop width (no sideways scroll). */
async function expectTableFits(page: Page) {
  const overflow = await page.locator("table").first().evaluate((t) => {
    const box = t.parentElement!;
    return box.scrollWidth - box.clientWidth;
  });
  expect(overflow, "lines table needs a sideways scroll at desktop width").toBeLessThanOrEqual(1);
}

async function pickPart(page: Page, query: string, name: string) {
  const box = page.getByPlaceholder(/Scan or search parts/);
  await box.fill(query);
  const opt = page.getByRole("button", { name: new RegExp(name) }).first();
  await expect(opt).toBeVisible({ timeout: 30_000 });
  await opt.click();
  await expect(box).toHaveValue("");
}

test("a. seed: supplier, part A with 80 in stock, part B with none", async ({ page }) => {
  await login(page);
  const req = page.request;
  const wh = await api<{ results: Array<{ id: string; is_default: boolean }> }>(req, "/inventory/warehouses/");
  const def = wh.results.find((w) => w.is_default) ?? wh.results[0];
  expect(def, "a default warehouse").toBeTruthy();
  warehouseId = def.id;

  const sup = await apiPost<{ id: string }>(req, "/inventory/suppliers/", {
    code: SUPPLIER.code, name: SUPPLIER.name, phone: "01711000001", status: "active",
  });
  supplierId = sup.id;

  const cats = await api<{ results: Array<{ id: string }> }>(req, "/site/categories/?page_size=100");
  expect(cats.results.length, "a product category").toBeGreaterThan(0);
  for (const [key, p] of [["A", PART_A], ["B", PART_B]] as const) {
    const out = await apiPost<{ id: string }>(req, "/site/products/", {
      name: p.name, part_number: p.pn, sku: p.sku, category: cats.results[0].id,
      price: p.price, cost_price: p.cost, status: "active", currency: "BDT", sales_mode: "quote_only",
      short_description: "E2E sales part.", description: "E2E sales part.", images: [],
    });
    productIds[key] = out.id;
  }

  // Opening stock for A: a cash purchase of 80.
  await apiPost(req, "/inventory/purchase-orders/direct/", {
    supplier: supplierId, warehouse: warehouseId,
    items: [{ product: productIds.A, ordered_quantity: 80, unit_cost: PART_A.cost }],
  });
  expect(await overview(req, "A")).toMatchObject({ on_hand: 80, reserved: 0, available: 80 });
  expect((await overview(req, "B")).on_hand).toBe(0);
});

test("b. new sales order: 100 of A (80 stock / 20 source), 5 of B, free-text line, invoice on", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await login(page);
  await page.goto("/admin/sales-orders/new");
  await expect(page.getByRole("heading", { name: "New sales order" })).toBeVisible({ timeout: 60_000 });

  await page.getByLabel("Name", { exact: true }).fill(CUSTOMER);

  await pickPart(page, PART_A.pn, PART_A.name);
  await page.getByLabel(`Quantity for ${PART_A.name}`, { exact: true }).fill("100");
  const rowA = page.locator("tbody tr").filter({ hasText: PART_A.name }).first();
  await expect(rowA.getByLabel("From stock", { exact: true })).toHaveValue("80");
  await expect(rowA).toContainText("To source 20");
  await expect(rowA).toContainText("80 available");

  await pickPart(page, PART_B.name, PART_B.name);
  await page.getByLabel(`Quantity for ${PART_B.name}`, { exact: true }).fill("5");
  const rowB = page.locator("tbody tr").filter({ hasText: PART_B.name }).first();
  await expect(rowB.getByLabel("From stock", { exact: true })).toHaveValue("0");
  await expect(rowB).toContainText("To source 5");

  await page.getByRole("button", { name: /Add part not in catalogue/ }).click();
  await page.getByLabel("Part name", { exact: true }).fill(FREE.name);
  await page.getByLabel(`Quantity for ${FREE.name}`, { exact: true }).fill("3");
  await page.getByLabel(`Unit price for ${FREE.name}`).fill(FREE.price);

  await expect(page.getByText(/108 units · 80 from\s+stock · 28 to source/)).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /Issue invoice now/ })).toBeChecked();
  // On by default; turned off here because this scenario delivers on two manual challans later.
  const challanBox = page.getByRole("checkbox", { name: /Create delivery challan now/ });
  await expect(challanBox).toBeChecked();
  await challanBox.uncheck();
  // 100×500 + 5×1200 + 3×250
  await expect(page.locator("aside").filter({ hasText: "Grand total" })).toContainText("56,750");
  await expectTableFits(page);
  await shot(page, "01-new-sales-order");
  await phoneShot(page, "02-new-sales-order-phone");
  expect(errors, errors.join("\n")).toEqual([]);

  await page.getByRole("button", { name: /^Create sales order$/ }).click();
  await expect(page).toHaveURL(/\/admin\/sales-orders\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  soId = page.url().split("/").pop()!;
  const so = await getSo(page.request);
  soNumber = so.order_number;
  expect(so.invoice_number).toMatch(/^INV-/);
  expect(lineOf(so, "A")).toMatchObject({ quantity: 100, qty_allocated: 80, qty_held: 80, qty_to_source: 20, qty_unsourced: 20 });
  expect(lineOf(so, "B")).toMatchObject({ quantity: 5, qty_allocated: 0, qty_to_source: 5, qty_unsourced: 5 });
  expect(lineOf(so, "FREE")).toMatchObject({ quantity: 3, product_name: FREE.name, qty_to_source: 3, qty_unsourced: 3 });
  expect(await overview(page.request, "A")).toMatchObject({ on_hand: 80, reserved: 80, available: 0 });
  expect(errors, errors.join("\n")).toEqual([]);
});

test("c. detail: invoice number, issue badges, price + qty locked", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await login(page);
  await page.goto(`/admin/sales-orders/${soId}`);
  await expect(page.getByRole("heading", { name: soNumber })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/INV-\d{2}-\d{6}/).first()).toBeVisible();
  await expect(page.getByText("Locked", { exact: true })).toBeVisible();
  await expect(page.getByText("28 units still need a supplier.")).toBeVisible();

  const rowA = page.locator("tbody tr").filter({ hasText: PART_A.name }).first();
  await expect(rowA.getByText("Needs PO")).toBeVisible();
  await expect(rowA.getByText("Needs supplier")).toBeVisible();
  await expect(rowA.getByText("Ready")).toBeVisible(); // 80 held
  const rowFree = page.locator("tbody tr").filter({ hasText: FREE.name }).first();
  await expect(rowFree.getByText("Needs product")).toBeVisible();

  await page.getByRole("button", { name: `Edit ${PART_A.name}` }).click();
  const editor = page.locator("tr").filter({ has: page.getByRole("button", { name: "Save line" }) });
  await expect(editor.getByLabel("Quantity", { exact: true })).toBeDisabled();
  await expect(editor.getByLabel("Unit price", { exact: true })).toBeDisabled();
  await expect(editor.getByText(/Invoice issued — quantity, price/)).toBeVisible();
  await expectTableFits(page);
  await shot(page, "03-detail-after-create");
  await phoneShot(page, "04-detail-phone");
  expect(errors, errors.join("\n")).toEqual([]);
});

test("c2. invoice date can be moved to the future after issuing; due date follows", async ({ page }) => {
  await login(page);
  await page.goto(`/admin/sales-orders/${soId}`);
  await page.getByRole("button", { name: /Change dates/ }).click({ timeout: 60_000 });
  const dialog = page.getByRole("dialog", { name: "Change invoice dates" });
  const before = await getSo(page.request);
  const day = 86_400_000;
  const plus = (iso: string, n: number) => new Date(Date.parse(iso) + n * day).toISOString().slice(0, 10);
  const target = plus(before.invoice_date!, 10);
  await dialog.getByLabel("Invoice date").fill(target);
  await expect(dialog.getByLabel("Due date")).toHaveValue(plus(before.due_date!, 10));
  await expect(dialog.getByText("This is a future date.")).toBeVisible();
  await shot(page, "03b-invoice-dates");
  await dialog.getByRole("button", { name: "Save dates" }).click();
  await expect(dialog).toBeHidden({ timeout: 20_000 });
  const after = await getSo(page.request);
  expect(after).toMatchObject({
    invoice_number: before.invoice_number,
    invoice_date: target,
    due_date: plus(before.due_date!, 10),
  });
});

test("d. sourcing queue lists the unsourced lines", async ({ page }) => {
  await login(page);
  await page.goto("/admin/sourcing");
  await expect(page.getByRole("heading", { name: "Sourcing" })).toBeVisible({ timeout: 60_000 });
  const rows = page.locator("tbody tr").filter({ hasText: soNumber });
  await expect(rows).toHaveCount(3, { timeout: 20_000 });
  await expect(rows.filter({ hasText: PART_A.name })).toContainText("20");
  await expect(rows.filter({ hasText: PART_B.name })).toContainText("5");
  await expect(rows.filter({ hasText: FREE.name })).toContainText("3");
  await shot(page, "05-sourcing-before");
});

test("e. set supplier + est. cost on a line, then create the purchase order", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await login(page);
  await page.goto(`/admin/sales-orders/${soId}`);
  await expect(page.getByRole("heading", { name: soNumber })).toBeVisible({ timeout: 60_000 });

  await page.getByRole("button", { name: `Edit ${PART_A.name}` }).click();
  const editor = page.locator("tr").filter({ has: page.getByRole("button", { name: "Save line" }) });
  await editor.getByLabel("Preferred supplier").selectOption({ label: SUPPLIER.name });
  await editor.getByLabel("Est. unit cost").fill("320");
  await editor.getByRole("button", { name: "Save line" }).click();
  await expect(page.getByText("Line updated").first()).toBeVisible({ timeout: 20_000 });
  await expect.poll(async () => {
    const l = lineOf(await getSo(page.request), "A");
    return [l.preferred_supplier?.id, l.estimated_unit_cost && Number(l.estimated_unit_cost)];
  }).toEqual([supplierId, 320]);
  const rowA = page.locator("tbody tr").filter({ hasText: PART_A.name }).first();
  await expect(rowA.getByText("Needs supplier")).toHaveCount(0);

  await page.getByRole("button", { name: /^Create purchase orders$/ }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Create purchase orders").first()).toBeVisible();
  await expect(dialog.getByLabel(`Supplier for ${PART_A.name}`)).toHaveValue(supplierId);
  await expect(dialog.getByLabel(`Unit cost for ${PART_A.name}`)).toHaveValue(/^320(\.00)?$/);
  await dialog.getByLabel(`Supplier for ${PART_B.name}`).selectOption({ label: SUPPLIER.name });
  await dialog.getByLabel(`Unit cost for ${PART_B.name}`).fill("800");
  await dialog.getByLabel(`Supplier for ${FREE.name}`).selectOption({ label: SUPPLIER.name });
  await dialog.getByLabel(`Unit cost for ${FREE.name}`).fill("120");
  await shot(page, "06-create-pos-dialog");
  await dialog.getByRole("button", { name: /^Create purchase orders$/ }).click();
  await expect(dialog.getByText("Purchase orders ready")).toBeVisible({ timeout: 20_000 });
  const link = dialog.getByRole("link", { name: /^PO-/ });
  await expect(link).toHaveCount(1);
  poNumber = (await link.innerText()).trim();
  poId = (await link.getAttribute("href"))!.split("/").pop()!;
  await dialog.getByRole("button", { name: "Done" }).click();

  const so = await getSo(page.request);
  for (const key of ["A", "B", "FREE"] as const) {
    const l = lineOf(so, key);
    expect(l.qty_unsourced, key).toBe(0);
    expect(l.sourcing_lines.map((s) => s.po_id), key).toEqual([poId]);
  }
  await expect(page.locator("tbody tr").filter({ hasText: PART_A.name }).first()).toContainText(`${poNumber} · 0/20`);
  const po = await api<{ number: string; status: string; items: Array<{ ordered_quantity: number; sales_order: { order_number: string } | null }> }>(
    page.request, `/inventory/purchase-orders/${poId}/`,
  );
  expect(po.number).toBe(poNumber);
  expect(po.status).toBe("draft");
  expect(po.items.map((i) => i.ordered_quantity).sort((a, b) => a - b)).toEqual([3, 5, 20]);
  expect(po.items.every((i) => i.sales_order?.order_number === soNumber)).toBeTruthy();
  await shot(page, "07-detail-po-linked");
  expect(errors, errors.join("\n")).toEqual([]);
});

test("f. sourcing queue no longer lists this order", async ({ page }) => {
  await login(page);
  await page.goto("/admin/sourcing");
  await expect(page.getByRole("heading", { name: "Sourcing" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("button", { name: "Refresh" })).toBeEnabled({ timeout: 20_000 });
  await expect(page.getByText(soNumber)).toHaveCount(0);
  const q = await api<{ groups: Array<{ lines: Array<{ order_id: string }> }> }>(page.request, "/inventory/sourcing-queue/");
  expect(q.groups.flatMap((g) => g.lines).filter((l) => l.order_id === soId)).toEqual([]);
  await shot(page, "08-sourcing-after");
});

test("g. purchase order: submit → approve → place → receive in full", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await login(page);
  await page.goto(`/admin/purchase-orders/${poId}`);
  await expect(page.getByText(poNumber).first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("link", { name: `For ${soNumber}` })).toHaveCount(3);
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
  await page.getByRole("button", { name: /^Receive goods/ }).first().click();
  for (const [name, qty] of [[PART_A.name, "20"], [PART_B.name, "5"], [FREE.name, "3"]] as const) {
    await expect(page.locator("table tbody tr").filter({ hasText: name }).locator('input[type="number"]')).toHaveValue(qty);
  }
  await shot(page, "09-po-receive");
  await page.getByRole("button", { name: /Post receipt/ }).click();
  await expect(page.getByText(/closed/i).first()).toBeVisible({ timeout: 20_000 });
  await shot(page, "10-po-received");
  expect(errors, errors.join("\n")).toEqual([]);
});

test("h. sales order: everything held, deliver 80 of A, then the rest", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await login(page);

  let so = await getSo(page.request);
  expect(so.fulfilment_status).toBe("ready");
  expect(lineOf(so, "A")).toMatchObject({ qty_held: 100, qty_need: 0 });
  expect(lineOf(so, "B")).toMatchObject({ qty_held: 5, qty_need: 0 });
  expect(lineOf(so, "FREE")).toMatchObject({ qty_held: 3, qty_need: 0 });
  expect(await overview(page.request, "A")).toMatchObject({ on_hand: 100, reserved: 100, available: 0, waiting: 0 });
  expect(await overview(page.request, "B")).toMatchObject({ on_hand: 5, reserved: 5, available: 0 });

  await page.goto(`/admin/sales-orders/${soId}`);
  await expect(page.getByRole("heading", { name: soNumber })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("108 units held and ready to deliver.")).toBeVisible();
  await expect(page.locator("tbody tr").filter({ hasText: PART_A.name }).first().getByText("Ready")).toBeVisible();
  await shot(page, "11-detail-ready");

  // Challan 1: 80 of A only.
  await page.getByRole("button", { name: /^Deliver$/ }).first().click();
  await page.getByLabel(`Deliver now: ${PART_A.name}`).fill("80");
  await page.getByLabel(`Deliver now: ${PART_B.name}`).fill("0");
  await page.getByLabel(`Deliver now: ${FREE.name}`).fill("0");
  await expect(page.getByText("Delivering 80 units across 1 line")).toBeVisible();
  await expect(page.getByLabel("Challan date")).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);
  await shot(page, "12-deliver-80");
  await page.getByRole("button", { name: /Post challan/ }).click();
  await expect(page.getByText("Delivery challans (1)")).toBeVisible({ timeout: 20_000 });
  so = await getSo(page.request);
  expect(so.fulfilment_status).toBe("partially_delivered");
  expect(lineOf(so, "A")).toMatchObject({ qty_delivered: 80, qty_held: 20 });
  expect(await overview(page.request, "A")).toMatchObject({ on_hand: 20, reserved: 20, available: 0 });
  await expectOverviewRow(page, PART_A.name, { on_hand: 20, held: 20, available: 0 });
  await shot(page, "13-stock-overview-after-80");

  // Challan 2: the rest.
  await page.goto(`/admin/sales-orders/${soId}`);
  await expect(page.getByText("28 units held and ready to deliver.")).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: /^Deliver$/ }).first().click();
  await expect(page.getByLabel(`Deliver now: ${PART_A.name}`)).toHaveValue("20");
  await expect(page.getByText("Delivering 28 units across 3 lines")).toBeVisible();
  await page.getByRole("button", { name: /Post challan/ }).click();
  await expect(page.getByText("Delivery challans (2)")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Delivered in full.")).toBeVisible();
  so = await getSo(page.request);
  expect(so.fulfilment_status).toBe("delivered");
  expect(so.status).toBe("delivered");
  for (const key of ["A", "B", "FREE"] as const) {
    const l = lineOf(so, key);
    expect(l.qty_delivered, key).toBe(l.quantity);
    expect(l.qty_held, key).toBe(0);
  }
  await expectTableFits(page);
  await shot(page, "14-detail-delivered");

  expect(await overview(page.request, "A")).toMatchObject({ on_hand: 0, reserved: 0, available: 0, waiting: 0 });
  expect(await overview(page.request, "B")).toMatchObject({ on_hand: 0, reserved: 0, available: 0, waiting: 0 });
  await expectOverviewRow(page, PART_B.name, { on_hand: 0, held: 0, available: 0 });
  await shot(page, "15-stock-overview-final");

  await page.goto("/admin/sales-orders");
  await expect(page.getByText(soNumber).first()).toBeVisible({ timeout: 60_000 });
  await shot(page, "16-sales-orders-list");
  expect(errors, errors.join("\n")).toEqual([]);
});
