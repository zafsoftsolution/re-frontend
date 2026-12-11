# Customers, receivables & statements — build spec

Shared contract for the backend (`re-backend`) and frontend (`re-frontend`).
Branch in both repos: `feature/customers`. Business context: Rakib Enterprise
sells garment-machine spare parts B2B in Bangladesh, mostly on credit to
garment factories, plus walk-in individuals. Currency BDT. Quote-first; staff
book sales orders (challan mode) and issue invoices.

## 1. Concepts

* **Customer** — a billing party, independent of any login. Two types:
  * `individual` — a person (mechanic, walk-in buyer).
  * `company` — a factory / business, with one or more **contacts**.
  A customer may optionally be linked to a `UserAccount` (portal / website
  login). Website sign-ups get a linked `individual` Customer automatically.
* **Invoice** = a sales `Order` with `invoice_number` set and not cancelled.
  It debits the customer on `invoiced_at`. Due date = `invoiced_at +
  customer.payment_terms_days`.
* **Money receipt (CustomerPayment)** — cash/bank/bKash/cheque received from a
  customer. Credits the customer. Allocated to invoices (explicitly or
  oldest-first). Any unallocated part is an **advance** (on-account credit),
  auto-applied to later invoices when payments are re-allocated.
* **Adjustment** — credit note (reduces what they owe: discount, write-off,
  goodwill) or debit note (adds: late fee, correction). Never edit history;
  void and re-enter instead.
* **Returns** — posted `OrderReturn`s credit the customer for `items_total`;
  a cash refund paid out to the customer debits it (`refund_amount`, when the
  refund is actually paid). Backend agent: read the existing return/refund flow
  and document the exact rule in code comments.
* **Balance** = opening balance + invoices + debit notes + refunds paid out
  − payments (posted) − credit notes − returns. Positive = customer owes us.

Nothing financial is ever hard-deleted: payments/adjustments are `void`ed with
a reason + actor + timestamp. Customers are soft-deleted (SafeDeleteModel) and
cannot be deleted while they have a non-zero balance or any invoice.

## 2. Backend (Django, `inventory` app — orders live there)

### Models
`Customer` (SafeDeleteModel)
- `id` UUID; `customer_number` unique, `CUS-00001` via `DocumentSequence`
  (see `inventory.sales.next_document_number`).
- `customer_type`: `individual` | `company`.
- `name` (required; person's full name or company legal name), `trade_name`.
- `phone` (required, normalised BD format, indexed), `alt_phone`, `email`,
  `website`.
- Company/tax: `bin_number` (VAT BIN), `tin_number`, `trade_license_no`.
- Individual: `nid_number` (staff-only; never in public APIs/PDFs).
- `billing_address` and `shipping_address` (JSON: line1, line2, area, city,
  district, postcode, country="Bangladesh").
- `segment`: retail | wholesale | business | dealer.
- Credit: `credit_limit` (nullable = no limit), `payment_terms_days` (default
  from `SiteSettings.default_payment_terms_days` for companies, 0 individuals),
  `opening_balance` (signed decimal, default 0), `opening_balance_date`.
- `status`: active | on_hold | blocked. On hold/blocked → creating a sales
  order for them fails unless `override_credit_hold` is passed by an admin;
  exceeding credit limit returns a warning field, not a hard error.
- `user` OneToOne → UserAccount (nullable, SET_NULL).
- `account_manager` FK → UserAccount staff (nullable).
- `tags` JSON list, `notes` text (internal), `created_by`, timestamps.
- Indexes: phone, email, bin_number, (customer_type, status), name trigram if
  available else plain index.

`CustomerContact` — customer FK (CASCADE), name, designation, phone, email,
`is_primary` (one primary per customer), `receives_statements` bool, notes.

`CustomerPayment` — `number` `MR-00001`; customer FK PROTECT; `date`;
`amount` > 0; `method`: cash | bank_transfer | cheque | bkash | nagad |
rocket | card | other; `reference`; `bank_name`, `cheque_number`,
`cheque_date`; `notes`; `status`: posted | void; `void_reason`, `voided_by`,
`voided_at`; `received_by`; timestamps. Property `unallocated_amount`.

`CustomerPaymentAllocation` — payment FK, order FK, `amount` > 0; unique
(payment, order). Σ allocations ≤ payment.amount; Σ per order ≤ order total.

`CustomerAdjustment` — `number` `CN-00001` / `DN-00001`; customer; `kind`
credit | debit; `date`; `amount` > 0; `reason`; optional `order` FK; status
posted | void + void fields; created_by.

`Order` additions: `customer` FK → Customer (nullable, PROTECT, indexed),
`amount_paid` decimal default 0 (denormalised from allocations, recomputed by
the service — same pattern as `PurchaseOrder.amount_paid`), `due_date` (set on
invoice). Add `PaymentStatus.PARTIALLY_PAID = "partially_paid"`. Keep existing
free-text `customer_name/company/phone/email` as the **snapshot** on the
document (filled from the Customer at booking).

### Services (`inventory/customers.py`)
- `create_customer`, `update_customer`, `find_duplicates(phone, email, bin,
  name)` → list of likely matches (normalised phone exact, email iexact, BIN
  exact, name icontains). Create refuses an exact phone/BIN duplicate unless
  `force=true`.
- `record_payment(customer, amount, ..., allocations=None, actor)` — atomic,
  `select_for_update` on affected orders; with no allocations, allocate oldest
  open invoice first (by due date then invoiced_at); recompute each order's
  `amount_paid` + `payment_status` (pending / partially_paid / paid) and set
  `paid_at` when fully paid (call the existing `commit_stock_after_payment`
  path exactly as `mark_paid` does today).
- `void_payment`, `allocate_unapplied(customer)` (apply advances to open
  invoices), `create_adjustment`, `void_adjustment`.
- `customer_balance(customer, as_of=None)` and `statement(customer, date_from,
  date_to)` → opening balance at `date_from`, chronological lines `{date, type
  (opening|invoice|payment|credit_note|debit_note|return|refund), number,
  description, debit, credit, balance, link_id}`, totals, closing balance,
  aging buckets on the closing date (current, 1–30, 31–60, 61–90, 90+ days past
  due, based on unpaid invoice remainders), and unallocated credit.
- Rewire `inventory.sales.mark_paid` to `record_payment` for the remaining
  balance allocated to that order (payment method/reference carried over) so
  the ledger always agrees with order payment status. Sales-order creation
  accepts `customer_id` (Customer UUID) and fills the snapshot fields; the old
  `customer` (user id) input stays supported by resolving/creating the linked
  Customer.
- Website orders (`place_order`, `place_direct_order`) set `order.customer`
  from the user's linked Customer (create it if missing).
- Signal: on `CustomerProfile` creation → ensure linked individual Customer.

### Migration / backfill
- Schema migration + data migration: for each user with orders or a
  CustomerProfile create a Customer (`company` if `CustomerProfile.company_name`
  set, else `individual`; carry credit_limit / payment_terms / tax id) and link
  their orders; recompute `amount_paid` for existing orders (paid → total).
  Must be idempotent and safe on production data.
- Management command `link_order_customers [--apply]` — dry-run by default;
  groups unlinked orders by normalised phone / company name and proposes
  Customers; only writes with `--apply`.

### API (prefix `/api/inventory/`, staff only — same permission class used by
the sales-order views)
- `customers/` list + create. List params: `search` (number, name,
  trade_name, phone, email, BIN, contact name/phone), `customer_type`,
  `status`, `segment`, `has_balance=1`, `overdue=1`, `account_manager`,
  `ordering` (name, -created_at, balance, last_invoice_at), pagination like
  other inventory lists. Each row includes annotated `balance`,
  `overdue_amount`, `total_invoiced`, `invoice_count`, `last_invoice_at`,
  `primary_contact`.
- `customers/{id}/` retrieve / patch / delete (soft; refuse with a clear
  message if balance ≠ 0 or invoices exist). Retrieve includes contacts,
  KPI block (balance, overdue, credit_limit, available_credit, total_invoiced,
  total_paid, avg_days_to_pay, last_payment), status flags.
- `customers/check-duplicates/?phone=&email=&bin=&name=`.
- `customers/{id}/contacts/` CRUD (nested or `customer-contacts/?customer=`).
- `customers/{id}/invoices/?status=open|paid|all` — invoices with total,
  amount_paid, balance, due_date, days_overdue.
- `customers/{id}/statement/?from=YYYY-MM-DD&to=YYYY-MM-DD` (JSON);
  `statement.pdf` (ReportLab, same visual style as `order_invoice_pdf.py`,
  company letterhead from SiteSettings incl. BIN; customer block; aging table;
  "Please pay by …" footer) and `statement.csv`.
- `customers/{id}/activity/` — merged timeline (invoices, payments, notes).
- `customers/export.csv`.
- `customer-payments/` list (filters: customer, method, status, date range)
  + create (`{customer, date, amount, method, reference, ..., allocations?:
  [{order, amount}]}`); `{id}/void/` (`{reason}`); `{id}/receipt.pdf` money
  receipt.
- `customer-adjustments/` list + create; `{id}/void/`.
- `customers/receivables-summary/` — totals for dashboard: total receivable,
  overdue, aging buckets, top 10 debtors.
- Existing sales-order serializers gain `customer` (`{id, customer_number,
  name, customer_type}`), `amount_paid`, `balance_due`, `due_date`.

### Tests (`inventory/test_customers.py`)
FIFO allocation, partial payments → statuses, void payment re-opens invoice,
advance then later invoice + allocate_unapplied, statement opening/closing and
running balance, aging buckets, credit notes, returns, duplicate detection,
delete guard, mark_paid ⇒ ledger consistency, data migration on a user with
orders, permissions (non-staff 403).

## 3. Frontend (Next.js admin portal, `src/app/(adminportal)/admin/…`)
Follow existing admin page patterns (look at `sales-orders`, `suppliers`,
`purchase-orders` pages and `src/lib/admin`, `src/lib/sales.ts`) — same
layout, typography, table, dialog, toast and fetch helpers. Taka formatting
via existing `format.ts`.

- **`/admin/customers`** (replace current page): header with "New customer"
  + "Export CSV"; KPI strip (total receivable, overdue, customers with
  balance, new this month) from `receivables-summary`; tabs All / Companies /
  Individuals; search; filters (status, segment, has balance, overdue);
  table: number, name (+trade name, type badge), primary contact/phone,
  balance (red when overdue), credit limit, last invoice, status. Row → detail.
- **`/admin/customers/new`** and edit: type switch (Individual / Company)
  that changes fields (company: legal & trade name, BIN/TIN/trade licence,
  contacts repeater; individual: name, NID). Phone with BD validation, live
  duplicate check (debounced `check-duplicates`, show "possible duplicate →
  open existing" panel, allow "create anyway"). Addresses (billing, "shipping
  same as billing"). Credit section: credit limit, payment terms, opening
  balance + date, status, account manager, tags, notes.
- **`/admin/customers/[id]`**: header (name, number, type, status, quick
  actions: New sales order (prefilled), Receive payment, Credit/debit note,
  Statement, Edit). KPI cards (balance, overdue, available credit, total
  invoiced, total paid). Tabs: Overview (details, contacts, aging mini
  table, recent activity) · Invoices (open/paid/all, balance per invoice,
  link to sales order) · Payments (list, void with reason, receipt PDF) ·
  Statement (date range presets: this month, last month, this quarter, FY
  July–June, custom; running-balance table; Download PDF / CSV; Print) ·
  Contacts (CRUD, primary) · Notes/Activity.
- **Receive payment dialog** (reachable from customer page, customer list
  row menu, and sales-order detail): amount, date, method (+ cheque/bank
  fields when relevant), reference, allocation table of open invoices with
  "auto (oldest first)" default and manual amounts, shows resulting advance.
- **`/admin/customer-payments`**: money-receipt register with filters and
  totals; add to Sidebar under SALES ("Payments received"). Sidebar
  "Customers" stays under PEOPLE.
- **Sales order new page**: customer picker searches `customers/` (name,
  phone, number, company), shows balance / credit limit / hold warning,
  "+ New customer" inline quick-create (minimal fields), walk-in free text
  still allowed. Sales order detail shows customer link, amount paid,
  balance due, due date, and uses Receive payment instead of only Mark paid.
- Admin dashboard: a "Receivables" card (total, overdue, top debtors) if a
  dashboard component exists that can take it cleanly.
- Types for all of the above in a dedicated `src/lib/customers.ts`.
- `npm run lint` and `npx tsc --noEmit` clean for touched files.
