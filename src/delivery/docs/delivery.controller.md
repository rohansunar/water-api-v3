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
- Sellers can review their delivery activity by week/month or any custom range using the `period` filter on the list endpoint.

## Date filter shapes

Read endpoints (`GET /`) accept the same date-filter family. Resolution order (first match wins):
1. `period=week|month` — uses the week/month containing `periodOf` (defaults to today).
2. `date=YYYY-MM-DD` — single day.
3. `from`/`to` — custom inclusive range (either side optional).
4. No filter — all rows (capped by `take`).

## Endpoints

### GET `/seller/deliveries`
List deliveries (filterable, paginated).

Default behaviour (no date filters): returns month-to-date records, i.e. from
the 1st of the current UTC month through the end of today (UTC).

**Request**
```http
GET /seller/deliveries?period=week&periodOf=2026-05-07&customerId=...&riderId=...&limit=20&skip=0
Authorization: Bearer <SELLER_JWT>
```

Other examples:
- `GET /seller/deliveries?period=month` — current month
- `GET /seller/deliveries?from=2026-05-01&to=2026-05-07` — custom range
- `GET /seller/deliveries?date=2026-05-07` — single day

**Response 200**
```json
{
  "data": [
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
  ],
  "skip": 0,
  "limit": 20,
  "total": 248,
  "hasMore": true
}
```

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
  "deliveryDate": "2026-05-13",
  "quantity": 3,
  "emptyReturned": 2,
  "isSkipped": false,
  "unitPrice": 32.00
}
```

- `deliveryDate` (optional ISO YYYY-MM-DD): the **business date** to record the
  delivery against. Defaults to server's UTC today. Prefer sending it explicitly
  when recording back-dated deliveries to avoid timezone drift around midnight.

**Response 201** — created `Delivery` row (see GET shape).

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

### POST `/seller/deliveries/finish-day/preview` (Phase 1, flagged)

Dark-launched behind `FINISH_DAY_PREVIEW=true` (env). When the flag is off the
route returns `404` and the legacy `POST /finish-day` stays the only path.

**Read-only.** Returns the planned delivery rows finish-day *would* create
(active customers in the area with no delivery for the target date), classified
into buckets, plus a stable `previewHash`. No `BatchJob`, no enqueue, no writes.

The list is paginated and **exceptions-first** (outliers → needs-attention →
auto). Page 1 (`skip` 0 or omitted) additionally returns the complete
`exceptions` set + `summary` so the client can render tabs without paging.

**Request**
```http
POST /seller/deliveries/finish-day/preview
Authorization: Bearer <SELLER_JWT>
Content-Type: application/json

{
  "deliveryDayAndAreaId": "5b22...",
  "deliveryDate": "2026-05-20",
  "skip": 0,
  "limit": 100
}
```

**Response 200**
```json
{
  "summary": { "total": 1500, "auto": 1480, "needsAttention": 15, "outliers": 5 },
  "previewHash": "9f2c...e1",
  "paging": { "skip": 0, "limit": 100, "total": 1500, "hasMore": true },
  "customers": [
    {
      "customerId": "c1...",
      "name": "Asha Devi",
      "plannedQuantity": 2,
      "plannedEmptyReturned": 2,
      "plannedSkip": false,
      "source": "CUSTOMER_DEFAULT",
      "lastDeliveredQuantity": 5,
      "confidence": "HIGH",
      "warnings": ["OUTLIER_VS_LAST"],
      "bucket": "outliers"
    }
  ],
  "exceptions": [ /* every non-auto customer (page 1 only) */ ]
}
```

- `source` is `CUSTOMER_DEFAULT` in Phase 1 (Phase 2 adds LAST_DELIVERED /
  SUBSCRIPTION / FALLBACK).
- `warnings`: `NO_DEFAULT` (default qty ≤ 0) and `OUTLIER_VS_LAST` (planned qty
  differs from the last delivered qty by ≥ 2×).
- `bucket`: `auto | needsAttention | outliers`.

---

### POST `/seller/deliveries/finish-day/confirm` (Phase 1, flagged)

Dark-launched behind `FINISH_DAY_PREVIEW=true` (same flag as preview).

Confirms a reviewed plan. The server recomputes `previewHash` from the
**current** targeting set; if it drifted (a customer was added / removed /
edited between preview and confirm) it rejects so the seller re-checks. On
success it enqueues through the **same** path as `POST /finish-day` (idempotency
key, backpressure 409, fee snapshot, BatchJob → BullMQ) with the seller's
per-customer `overrides` persisted on the BatchJob for the worker to merge.

Only **changed** rows go in `overrides` — everything else falls back to the
customer default. `isSkipped: true` records quantity 0.

**Request**
```http
POST /seller/deliveries/finish-day/confirm
Authorization: Bearer <SELLER_JWT>
Content-Type: application/json
Idempotency-Key: 0d7c8e2a-3b41-4c63-9a02-aef10f3f5e21

{
  "deliveryDayAndAreaId": "5b22...",
  "deliveryDate": "2026-05-20",
  "previewHash": "9f2c...e1",
  "overrides": [
    { "customerId": "c1...", "quantity": 4 },
    { "customerId": "c2...", "isSkipped": true }
  ]
}
```

**Response 202** — same shape as `POST /finish-day` (`batchJobId`, `status`,
counters, `duplicate`). Poll `GET /finish-day/:batchJobId`.

**Errors**
- `409 Conflict` `{ "code": "PREVIEW_STALE" }` — the list changed since preview;
  re-preview before confirming.
- `409 Conflict` — a finish-day batch is already QUEUED/RUNNING for this
  seller + date + area (carries the in-flight `batchJobId`).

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
