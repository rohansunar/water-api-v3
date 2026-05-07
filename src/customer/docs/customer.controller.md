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

**Request**
```http
GET /seller/customers
Authorization: Bearer <SELLER_JWT>
```

**Response 200**
```json
[
  {
    "id": "9a1d...",
    "sellerId": "1d5d...",
    "name": "Ravi Kumar",
    "nameLocal": "रवि कुमार",
    "phone": "+919812345678",
    "address": "Plot 12, Sector 7",
    "defaultQuantity": 2,
    "pricePerJar": "30.00",
    "deliveryDayAndAreaId": "5b22...",
    "routeOrder": 4,
    "jarBalance": 0,
    "balance": "0.00",
    "isActive": true
  }
]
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
