# Product Sale Controller (Seller)

Base path: `/seller/product-sales`
Role required: `SELLER`

## Business / Feature Logic
- Records sales of accessory `Product`s. Persisted in the `Sale` table (Prisma `@@map("ProductSale")`).
- Validates that customer, optional rider, and product all belong to the same seller.
- Inactive products cannot be sold (`400 Bad Request`).
- `unitPrice` defaults to `product.price`; `totalAmount = unitPrice × quantity`.
- `paymentType`: `CASH` is settled instantly; `BILL` rolls into the customer's invoice for the month.
- List capped at 500 rows, ordered by date desc.
- Sellers can adjust a wrongly recorded sale via `PATCH /:id` (recomputes `totalAmount` when `quantity` or `unitPrice` changes) or remove it via `DELETE /:id`.
- Sellers can review their sales activity by week / month / custom range using the `period` filter on the list and summary endpoints.

## Date filter shapes

`GET /` and `GET /summary` accept the same filter family. Resolution order (first match wins):
1. `period=week|month` — uses the week/month containing `periodOf` (defaults to today).
2. `date=YYYY-MM-DD` — single day.
3. `from`/`to` — custom inclusive range (either side optional).
4. No filter — all rows (capped by `take`).

## Endpoints

### GET `/seller/product-sales`
List sales (filterable).

**Request**
```http
GET /seller/product-sales?period=week&customerId=...&paymentType=CASH
Authorization: Bearer <SELLER_JWT>
```

Other examples:
- `GET /seller/product-sales?period=month` — current month
- `GET /seller/product-sales?from=2026-05-01&to=2026-05-07` — custom range
- `GET /seller/product-sales?date=2026-05-07` — single day

**Response 200**
```json
[
  {
    "id": "s1...",
    "sellerId": "1d5d...",
    "customerId": "9a1d...",
    "riderId": null,
    "productId": "p1...",
    "date": "2026-05-07T08:21:00.000Z",
    "quantity": 2,
    "unitPrice": "150.00",
    "totalAmount": "300.00",
    "paymentType": "CASH",
    "product": { "id": "p1...", "name": "Hand Pump" }
  }
]
```

---

### GET `/seller/product-sales/summary`
Aggregated totals over the same filter family. Use this for weekly / monthly / custom-range reports.

**Request**
```http
GET /seller/product-sales/summary?period=month&periodOf=2026-05-07
Authorization: Bearer <SELLER_JWT>
```

Optional filters: `customerId`, `riderId`, `productId`, `paymentType`.

**Response 200**
```json
{
  "range": { "type": "month", "from": "2026-05-01", "to": "2026-05-31" },
  "totalRecords": 42,
  "totalQuantity": 87,
  "cashSales": "9500.00",
  "billSales": "3200.00",
  "totalAmount": "12700.00"
}
```

---

### POST `/seller/product-sales`
Record a sale.

**Request**
```http
POST /seller/product-sales
Authorization: Bearer <SELLER_JWT>
Content-Type: application/json

{
  "customerId": "9a1d...",
  "riderId": "f4e8...",
  "productId": "p1...",
  "quantity": 2,
  "paymentType": "CASH",
  "unitPrice": 150
}
```

**Response 201** — created `Sale` row.

**Errors**
- `404 Not Found` — customer/rider/product not in seller scope.
- `400 Bad Request` — product is inactive.

---

### PATCH `/seller/product-sales/:id`
Adjust a wrongly recorded sale. Any combination of `quantity`, `unitPrice`, `paymentType` may be supplied. `totalAmount` is recomputed whenever `quantity` or `unitPrice` changes (using the new value, falling back to the existing one for the unchanged side).

**Request**
```http
PATCH /seller/product-sales/s1...
Authorization: Bearer <SELLER_JWT>
Content-Type: application/json

{ "quantity": 3, "unitPrice": 145, "paymentType": "BILL" }
```

**Response 200** — updated `Sale` row.

**Errors**
- `404 Not Found` — sale not owned by this seller.

---

### DELETE `/seller/product-sales/:id`
Hard-delete a wrongly recorded sale. Use when the row should never have existed (e.g. wrong customer / wrong product). For value-only mistakes, prefer `PATCH /:id`.

**Request**
```http
DELETE /seller/product-sales/s1...
Authorization: Bearer <SELLER_JWT>
```

**Response 200**
```json
{ "id": "s1...", "deleted": true }
```

**Errors**
- `404 Not Found` — sale not owned by this seller.
