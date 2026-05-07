# DeliveryDayAndArea Controller (Seller)

Base path: `/seller/delivery-days-and-areas`
Role required: `SELLER`

## Business / Feature Logic
- A `DeliveryDayAndArea` is a logical grouping that combines a delivery day (e.g. Mon-Wed-Fri) with an area / route name. Customers are bucketed into one of these.
- Names are unique per seller (`(sellerId, name)`); a duplicate name returns `409 Conflict` (translated from Prisma `P2002`).
- `softDelete` toggles `isActive = false` and preserves historical references on customers.

## Endpoints

### GET `/seller/delivery-days-and-areas`
List the seller's active day-and-area buckets, sorted by name.

**Response 200**
```json
[
  { "id": "5b22...", "sellerId": "1d5d...", "name": "Mon-Wed-Fri / Sector 7", "isActive": true, "createdAt": "2026-04-01T00:00:00.000Z" }
]
```

---

### POST `/seller/delivery-days-and-areas`
Create a day-and-area.

**Request**
```json
{ "name": "Tue-Thu-Sat / Sector 9" }
```

**Errors**
- `409 Conflict` — name already exists for this seller.

---

### PATCH `/seller/delivery-days-and-areas/:id`
Update name / `isActive`.

---

### DELETE `/seller/delivery-days-and-areas/:id`
Soft-delete (sets `isActive = false`).
