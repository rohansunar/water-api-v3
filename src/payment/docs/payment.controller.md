# Payment Controller (Seller)

Base path: `/seller/payments`
Role required: `SELLER`

## Business / Feature Logic
- Records customer payments. A payment may optionally reference an `Invoice`.
- If `invoiceId` is set, the system verifies the invoice belongs to the same customer + seller.
- **A fully paid invoice cannot take more payments.** If the referenced invoice already has `paidAt` set (cumulative payments covered its total), the request is rejected and no payment row is stored. To record an over-payment as customer credit, send the payment without an `invoiceId`.
- **No `paymentDate`.** A payment is timestamped by when it is recorded (`createdAt`). Listing, filtering (`from`/`to`) and reporting all use `createdAt`.
- `method` is a `PaymentMethod` enum: `CASH` (default), `UPI`, `BANK_TRANSFER`, `CARD`, `CHEQUE`, `OTHER`.
- `transactionId` is **required** for digital methods (`UPI`, `BANK_TRANSFER`, `CARD`, `CHEQUE`) so payments can be reconciled against bank/UPI statements. It is optional for `CASH` / `OTHER`.
- **Only invoice payments move the customer balance.** A positive `Customer.balance` is money the customer owes. A payment that carries an `invoiceId` decrements the balance by `amount`, atomically with the payment write:
  - under-payment → balance stays positive (remainder still owed)
  - exact payment → balance reaches `0`
  - over-payment → balance goes negative (a credit applied to future invoices)
  - A payment **without** an `invoiceId` is recorded as a standalone row and does **not** change `Customer.balance`.
- After a payment is created against an invoice, the invoice is checked: if cumulative `payments.amount` ≥ `invoice.totalAmount`, the invoice's `paidAt` is set to "now". The payment, balance decrement and `paidAt` flag commit in one transaction.
- List is capped at 500 rows, ordered by `createdAt` (newest first).

## Endpoints

### GET `/seller/payments`
List payments (filterable). `from`/`to` filter on `createdAt` (the `to` day is fully included).

**Request**
```http
GET /seller/payments?customerId=...&from=2026-04-01&to=2026-04-30
Authorization: Bearer <SELLER_JWT>
```

**Response 200**
```json
[
  {
    "id": "pay1...",
    "sellerId": "1d5d...",
    "customerId": "9a1d...",
    "invoiceId": "inv1...",
    "amount": "500.00",
    "method": "UPI",
    "transactionId": "UPI-2026041512345",
    "note": "partial",
    "createdAt": "2026-04-15T10:01:00.000Z",
    "customer": { "id": "9a1d...", "name": "Ravi Kumar", "phone": "+919812345678" }
  }
]
```

---

### POST `/seller/payments`
Record a payment.

**Request**
```http
POST /seller/payments
Authorization: Bearer <SELLER_JWT>
Content-Type: application/json

{
  "customerId": "9a1d...",
  "invoiceId": "inv1...",
  "amount": 500,
  "method": "UPI",
  "transactionId": "UPI-2026041512345",
  "note": "partial"
}
```
`method` defaults to `CASH` when omitted. `transactionId` may be omitted only for `CASH` / `OTHER`.

**Response 201** — created `Payment` row. If an `invoiceId` was supplied, the customer's `balance` has been decremented by `amount`; otherwise the balance is unchanged.

**Errors**
- `404 Not Found` — customer or invoice not found / not owned by seller.
- `400 Bad Request` — `transactionId` missing for a digital `method`, the referenced invoice is already fully paid, or invalid `from`/`to` date in the list filter.
