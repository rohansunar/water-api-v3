# Invoice Controller (Seller)

Base path: `/seller/invoices`
Role required: `SELLER`

## Business / Feature Logic
- One invoice per `(customerId, month)` (unique). `month` is `YYYY-MM`.
- Invoice line items combine: jar deliveries (`quantity × unitPrice`), `BILL` product sales, and any unpaid `previousBalance` rolled forward from earlier months.
- `generate` is **idempotent**: it `upsert`s by `(customerId, month)`. Calling it twice in the same month refreshes the totals.
- `generate` skips a customer when the month has no deliveries, no BILL sales, and no carryover balance — the response reports a `skipped` count.
- `generate` keeps `Customer.balance` in sync: after upserting an invoice it sets the customer's balance to that customer's **latest** invoice outstanding (`totalAmount − payments applied to it`), transactionally with the upsert. Only the latest invoice is used because earlier unpaid invoices are already rolled into its `previousBalance` (summing all invoices would double-count). A negative balance is a credit carried forward. Skipped customers keep their existing balance.
- `paidAt` is set on an invoice when its linked payments cover the full `totalAmount` (handled in `PaymentService`, not here).
- Read endpoints enrich the invoice with `lineItems` and computed `paidTotal` / `outstanding` strings (formatted to 2 decimals).

## Endpoints

### GET `/seller/invoices`
List invoices, capped at 500 rows.

**Request**
```http
GET /seller/invoices?customerId=...&month=2026-04&from=2026-01-01&to=2026-04-30
Authorization: Bearer <SELLER_JWT>
```

**Response 200**
```json
[
  {
    "id": "inv1...",
    "sellerId": "1d5d...",
    "customerId": "9a1d...",
    "month": "2026-04",
    "periodFrom": "2026-04-01",
    "periodTo": "2026-04-30",
    "jarsQuantity": 60,
    "jarsTotal": "1800.00",
    "productsTotal": "240.00",
    "previousBalance": "0.00",
    "totalAmount": "2040.00",
    "paidAt": null,
    "customer": { "id": "9a1d...", "name": "Ravi Kumar", "phone": "+919812345678" }
  }
]
```

---

### GET `/seller/invoices/:id`
Fetch one invoice with line items, paid total, and outstanding amount.

**Response 200**
```json
{
  "id": "inv1...",
  "month": "2026-04",
  "totalAmount": "2040.00",
  "customer": { "id": "9a1d...", "name": "Ravi Kumar", "phone": "+919812345678" },
  "payments": [
    { "id": "pay1...", "amount": "500.00", "method": "UPI", "transactionId": "UPI-2026041512345", "note": "partial", "createdAt": "2026-04-15T10:01:00.000Z" }
  ],
  "lineItems": {
    "deliveries": [ /* Delivery rows in this month */ ],
    "sales": [ /* BILL sales in this month, with product summary */ ]
  },
  "paidTotal": "500.00",
  "outstanding": "1540.00"
}
```

---

### GET `/seller/invoices/customer/:customerId`
List a customer's invoices for the **last 12 months** (current month inclusive), newest first. Lightweight view: no `lineItems`, and the related customer is trimmed to `name` only.

**Response 200**
```json
[
  {
    "id": "inv1...",
    "month": "2026-05",
    "totalAmount": "2040.00",
    "paidAt": null,
    "customer": { "name": "Ravi Kumar" },
    "payments": [
      { "id": "pay1...", "amount": "500.00", "method": "CASH", "note": "partial", "createdAt": "2026-05-15T10:01:00.000Z" }
    ]
  }
]
```
Returns `[]` when the customer has no invoices in the window.

**Errors**
- `404 Not Found` — customer not owned by seller.

---

### POST `/seller/invoices/generate`
Generate (or refresh) invoices for the seller for a month.

**Request — for all active customers**
```json
{ "month": "2026-04" }
```

**Request — for a single customer**
```json
{ "month": "2026-04", "customerId": "9a1d..." }
```

**Response 201**
```json
{
  "month": "2026-04",
  "count": 38,
  "skipped": 4,
  "invoices": [ /* upserted Invoice rows */ ]
}
```

---

### POST `/seller/invoices/customer/:customerId/generate`
Generate (or refresh) the invoice for a single customer for a month (defaults to current month).

**Request**
```json
{ "month": "2026-04" }
```

**Response 201**
```json
{
  "month": "2026-04",
  "generated": true,
  "invoice": { /* upserted Invoice */ }
}
```

If there's nothing to bill, `generated` is `false` and `invoice` is `null`.
