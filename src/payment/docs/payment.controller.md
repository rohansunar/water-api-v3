# Payment Controller (Seller)

Base path: `/seller/payments`
Role required: `SELLER`

## Business / Feature Logic
- Records customer payments. A payment may optionally reference an `Invoice`.
- If `invoiceId` is set, the system verifies the invoice belongs to the same customer + seller.
- After a payment is created against an invoice, the invoice is checked: if cumulative `payments.amount` ≥ `invoice.totalAmount`, the invoice's `paidAt` is set to "now".
- `paymentDate` defaults to today (UTC) when omitted.
- List is capped at 500 rows, ordered by `paymentDate` then `createdAt`.

## Endpoints

### GET `/seller/payments`
List payments (filterable).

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
    "paymentDate": "2026-04-15",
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
  "paymentDate": "2026-04-15",
  "note": "partial"
}
```

**Response 201** — created `Payment` row.

**Errors**
- `404 Not Found` — customer or invoice not found / not owned by seller.
- `400 Bad Request` — invalid date format.
