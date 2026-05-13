# Customer Controller (Seller)

Base path: `/seller/customers`
Role required: `SELLER`

## Business / Feature Logic
- Each `Customer` belongs to exactly one seller (`sellerId`).
- Customers are sorted by their delivery day-and-area name → `routeOrder` → `name` to mirror a rider's route.
- `softDelete` flips `isActive` to `false`; the row is preserved for invoicing/history.
- Optional `riderId` must belong to the same seller (else `403`).
- CSV bulk upload validates each row independently and returns successes + per-row errors. Phone numbers must match E.164.

## Endpoints

### GET `/seller/customers`
List the seller's active customers, ordered for route delivery.

**Query parameters**
- `isActive` (boolean, optional) — defaults to `true`.
- `search` (string, optional, ≤100 chars) — case-insensitive match against `name`, `nameLocal`, `phone`.
- `deliveryDayAndAreaId` (UUID, optional) — return only customers assigned to this delivery day-and-area. The value must belong to the authenticated seller; otherwise the response is an empty list (tenant isolation).
- `limit` (int, optional) — page size, capped at `MAX_PAGE_SIZE`.
- `skip` (int, optional) — 1-based page number (e.g. `skip=2` with `limit=20` returns rows 21-40).

**Request**
```http
GET /seller/customers?deliveryDayAndAreaId=5b22aaaa-bbbb-cccc-dddd-eeeeffff0000
Authorization: Bearer <SELLER_JWT>
```

**Response 200**
```json
{
  "data": [
    {
      "id": "9a1d...",
      "sellerId": "1d5d...",
      "name": "Ravi Kumar",
      "nameLocal": "रवि कुमार",
      "phone": "+919812345678",
      "defaultQuantity": 2,
      "pricePerJar": "30.00",
      "jarBalance": 0,
      "balance": "0.00",
      "deliveryDayAndAreaName": "Mon - Sector 7"
    }
  ],
  "skip": 0,
  "limit": 20,
  "total": 1,
  "hasMore": false
}
```

---

### GET `/seller/customers/:id`
Fetch a single customer.

**Errors**
- `404 Not Found` — customer not owned by the seller.

---

### POST `/seller/customers`
Create a customer.

**Request**
```json
{
  "name": "Ravi Kumar",
  "phone": "+919812345678",
  "defaultQuantity": 2,
  "pricePerJar": 30,
  "deliveryDayAndAreaId": "5b22..."
}
```

**Response 201** — created `Customer`.

---

### PATCH `/seller/customers/:id`
Partially update a customer.

**Request**
```json
{ "address": "New Address", "routeOrder": 7 }
```

---

### DELETE `/seller/customers/:id`
Soft-delete (sets `isActive = false`).

---

### POST `/seller/customers/bulk` — multipart/form-data
Upload a CSV of customers (max 5 MB, `file` field).

**CSV columns**
`name, nameLocal, phone, address, lat, lng, defaultQuantity, pricePerJar, deliveryDayAndAreaId, routeOrder`

**Response 201**
```json
{
  "totalRows": 50,
  "created": 48,
  "failed": 2,
  "errors": [
    { "row": 4, "reason": "phone must be E.164 format" },
    { "row": 17, "reason": "deliveryDayAndAreaId must be a UUID" }
  ]
}
```
