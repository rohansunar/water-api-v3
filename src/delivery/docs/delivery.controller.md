# Delivery Controller (Seller)

Base path: `/seller/deliveries`
Role required: `SELLER`

## Business / Feature Logic
- Records jar deliveries against a `Customer` belonging to the authenticated seller.
- A delivery row stores `quantity`, `emptyReturned`, `isSkipped`, and the `unitPrice` snapshot at the time of delivery.
- If `isSkipped = true`, `quantity` is forced to `0`.
- `unitPrice` defaults to the customer's `pricePerJar` when not supplied.
- `emptyReturned` defaults to `quantity` when not supplied.
- "Finish day" closes out a delivery day: any active customers in the chosen day-and-area without a delivery today get a default delivery row (using each customer's `defaultQuantity` and `pricePerJar`), then a daily summary is returned.
- Riders are optional but, if provided, must belong to the seller.

## Endpoints

### GET `/seller/deliveries`
List deliveries (filterable). Capped at 500 rows.

**Request**
```http
GET /seller/deliveries?date=2026-05-07&customerId=...&riderId=...&from=2026-05-01&to=2026-05-07
Authorization: Bearer <SELLER_JWT>
```

**Response 200**
```json
[
  {
    "id": "8f5c3...",
    "sellerId": "...",
    "customerId": "...",
    "riderId": null,
    "date": "2026-05-07T00:00:00.000Z",
    "quantity": 2,
    "emptyReturned": 2,
    "isSkipped": false,
    "unitPrice": "30.00",
    "createdAt": "2026-05-07T08:01:00.000Z"
  }
]
```

---

### POST `/seller/deliveries`
Record a single delivery.

**Request**
```http
POST /seller/deliveries
Authorization: Bearer <SELLER_JWT>
Content-Type: application/json

{
  "customerId": "9a1d...",
  "deliveryDayAndAreaId": "5b22...",
  "riderId": "f4e8...",
  "quantity": 3,
  "emptyReturned": 2,
  "isSkipped": false,
  "unitPrice": 32.00
}
```

**Response 201** — created `Delivery` row (see GET shape).

---

### POST `/seller/deliveries/bulk`
Record multiple deliveries for the same delivery day-and-area in one request.

**Request**
```http
POST /seller/deliveries/bulk
Authorization: Bearer <SELLER_JWT>
Content-Type: application/json

{
  "deliveryDayAndAreaId": "5b22...",
  "riderId": "f4e8...",
  "items": [
    { "customerId": "9a1d...", "quantity": 2 },
    { "customerId": "8a4c...", "isSkipped": true }
  ]
}
```

**Response 201**
```json
{ "riderId": "f4e8...", "count": 2 }
```

---

### POST `/seller/deliveries/finish-day`
Close out the day for a given delivery day-and-area: fill missing default deliveries and return a summary.

**Request**
```http
POST /seller/deliveries/finish-day
Authorization: Bearer <SELLER_JWT>
Content-Type: application/json

{
  "deliveryDayAndAreaId": "5b22...",
  "riderId": "f4e8..."
}
```

**Response 201**
```json
{
  "date": "2026-05-07",
  "deliveryDayAndAreaId": "5b22...",
  "defaultsAdded": 4,
  "totalCustomers": 12,
  "skippedCustomers": 1,
  "totalJarsDelivered": 24,
  "emptyJarsCollected": 22
}
```

---

### PATCH `/seller/deliveries/:id`
Update an existing delivery (quantity / emptyReturned / isSkipped).

**Request**
```http
PATCH /seller/deliveries/9c1a...
Authorization: Bearer <SELLER_JWT>
Content-Type: application/json

{ "quantity": 4, "emptyReturned": 4, "isSkipped": false }
```

**Response 200** — updated `Delivery` row.

**Errors**
- `404 Not Found` — delivery not owned by this seller.
