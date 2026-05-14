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
- Sellers can adjust a wrongly recorded delivery via `PATCH /:id` (quantity / emptyReturned / isSkipped / unitPrice) or remove it via `DELETE /:id`.
- Sellers can review their delivery activity by week/month or any custom range using the `period` filter on the list and summary endpoints.

## Date filter shapes

All read endpoints (`GET /` and `GET /summary`) accept the same date-filter family. Resolution order (first match wins):
1. `period=week|month` — uses the week/month containing `periodOf` (defaults to today).
2. `date=YYYY-MM-DD` — single day.
3. `from`/`to` — custom inclusive range (either side optional).
4. No filter — all rows (capped by `take`).

## Endpoints

### GET `/seller/deliveries`
List deliveries (filterable). Capped at 500 rows.

**Request**
```http
GET /seller/deliveries?period=week&periodOf=2026-05-07&customerId=...&riderId=...
Authorization: Bearer <SELLER_JWT>
```

Other examples:
- `GET /seller/deliveries?period=month` — current month
- `GET /seller/deliveries?from=2026-05-01&to=2026-05-07` — custom range
- `GET /seller/deliveries?date=2026-05-07` — single day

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

### GET `/seller/deliveries/summary`
Aggregated totals over the same filter family. Use this for weekly / monthly / custom-range reports.

**Request**
```http
GET /seller/deliveries/summary?period=month&periodOf=2026-05-07
Authorization: Bearer <SELLER_JWT>
```

Optional filters: `customerId`, `riderId`, `deliveryDayAndAreaId`.

**Response 200**
```json
{
  "range": { "type": "month", "from": "2026-05-01", "to": "2026-05-31" },
  "totalRecords": 248,
  "skippedRecords": 9,
  "totalJarsDelivered": 482,
  "emptyJarsCollected": 461,
  "jarsRevenue": "14460.00"
}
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

### POST `/seller/deliveries/finish-day` (async, Phase 2)
Close out the day for a given delivery day-and-area. As of Phase 2 this is an
**asynchronous** endpoint: it creates a `BatchJob`, enqueues it to BullMQ, and
returns `202 Accepted` immediately. Use `GET /finish-day/:batchJobId` to poll
progress.

The legacy synchronous behaviour is still available behind `SYNC_FINISH_DAY=true`
(env), for one release as a rollout safety net.

**Request**
```http
POST /seller/deliveries/finish-day
Authorization: Bearer <SELLER_JWT>
Content-Type: application/json
Idempotency-Key: 0d7c8e2a-3b41-4c63-9a02-aef10f3f5e21

{
  "deliveryDayAndAreaId": "5b22...",
  "riderId": "f4e8...",
  "deliveryDate": "2026-05-13"
}
```

- `Idempotency-Key` (recommended): client-supplied UUID. A retry with the same
  key returns the existing batch job (the response carries `duplicate: true`).
- `deliveryDate` (optional ISO YYYY-MM-DD): the **business date** the seller is
  closing. Defaults to server's UTC today. Prefer sending it explicitly to avoid
  timezone drift around midnight.

**Response 202**
```json
{
  "batchJobId": "9a1d6...",
  "status": "QUEUED",
  "totalCustomers": 5000,
  "processedCustomers": 0,
  "failedCustomers": 0,
  "deliveryDate": "2026-05-13",
  "duplicate": false
}
```

**Errors**
- `409 Conflict` — a finish-day batch is already QUEUED/RUNNING for this
  seller + date + area. Body carries the in-flight `batchJobId`.

---

### GET `/seller/deliveries/finish-day/:batchJobId`
Poll batch-job progress. Mobile clients should poll every 1–2 seconds until
`status` is `COMPLETED`, `FAILED`, or `CANCELLED`.

**Request**
```http
GET /seller/deliveries/finish-day/9a1d6...
Authorization: Bearer <SELLER_JWT>
```

**Response 200**
```json
{
  "batchJobId": "9a1d6...",
  "status": "RUNNING",
  "totalCustomers": 5000,
  "processedCustomers": 2500,
  "failedCustomers": 0,
  "deliveryDate": "2026-05-13",
  "duplicate": false
}
```

`status` can be `QUEUED | RUNNING | COMPLETED | FAILED | CANCELLED`.

**Errors**
- `404 Not Found` — `batchJobId` does not belong to this seller.

---

### PATCH `/seller/deliveries/:id`
Adjust a wrongly recorded delivery. Any combination of `quantity`, `emptyReturned`, `isSkipped`, `unitPrice` may be supplied. If `isSkipped` is set to `true`, `quantity` is forced to `0` regardless of the value passed.

**Request**
```http
PATCH /seller/deliveries/9c1a...
Authorization: Bearer <SELLER_JWT>
Content-Type: application/json

{ "quantity": 4, "emptyReturned": 4, "isSkipped": false, "unitPrice": 32.00 }
```

**Response 200** — updated `Delivery` row.

**Errors**
- `404 Not Found` — delivery not owned by this seller.

---

### DELETE `/seller/deliveries/:id`
Hard-delete a wrongly recorded delivery. Use when the row should never have existed (e.g. wrong customer chosen). For value-only mistakes, prefer `PATCH /:id`.

**Request**
```http
DELETE /seller/deliveries/9c1a...
Authorization: Bearer <SELLER_JWT>
```

**Response 200**
```json
{ "id": "9c1a...", "deleted": true }
```

**Errors**
- `404 Not Found` — delivery not owned by this seller.
