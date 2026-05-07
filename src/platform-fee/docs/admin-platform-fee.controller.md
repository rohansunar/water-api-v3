# Admin Platform Fee Controller

Base path: `/admin/platform-fee`
Role required: `ADMIN`

## Business / Feature Logic
- A single active `PlatformFee` row at a time defines the platform's billable charges to sellers.
- Three charges are configured on the same row:
  - `deliveryFeePct` — percentage charged on each delivery (`unitPrice × quantity`).
  - `saleFeePct` — percentage charged on each product sale (`unitPrice × quantity`).
  - `whatsappFee` — fixed amount charged to each seller once per month (one-time monthly fixed fee).
- When admin updates the config, the previous active row is marked `isActive=false` and a new active row is created (history preserved for auditability).
- When a delivery or sale is recorded, the **active** percentages are snapshotted onto the row (`platformFeePct`, `platformFeeAmount`). Updating an existing record recomputes the fee using the snapshot pct (so historical fees don't shift if admin later changes config).
- Fee bases:
  - Delivery: `unitPrice × quantity`
  - Sale: `totalAmount` (i.e. `unitPrice × quantity`)
- Fee formula: `feeAmount = base × pct / 100`
- If no active config exists, all three values default to `0.00`.

## Endpoints

### GET `/admin/platform-fee`
Return the currently active config (or `null` if none).

**Request**
```http
GET /admin/platform-fee
Authorization: Bearer <ADMIN_JWT>
```

**Response 200**
```json
{
  "id": "ab12...",
  "deliveryFeePct": "5.00",
  "saleFeePct": "3.50",
  "whatsappFee": "199.00",
  "isActive": true,
  "effectiveFrom": "2026-05-07T00:00:00.000Z",
  "createdAt": "2026-05-07T00:00:00.000Z"
}
```

---

### PUT `/admin/platform-fee`
Update the active platform fee config. Any omitted field carries over from the prior active row (or `0.00` if there was none).

**Request**
```http
PUT /admin/platform-fee
Authorization: Bearer <ADMIN_JWT>
Content-Type: application/json

{
  "deliveryFeePct": 5.00,
  "saleFeePct": 3.50,
  "whatsappFee": 199.00
}
```

**Response 200** — newly created active `PlatformFee` row (same shape as GET).

**Errors**
- `400 Bad Request` — percentage out of range (must be `0..100` with at most 2 decimals) or `whatsappFee` negative.
