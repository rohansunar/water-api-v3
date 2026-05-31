# Dashboard Controller (Seller)

Base path: `/seller/dashboard`
Role required: `SELLER`

## Business / Feature Logic
- Aggregates seller-scoped data across deliveries, sales, and payments for a given window.
- Window resolution rules (in priority order):
  1. `date` → exact UTC day
  2. `from` and/or `to` → range (`gte` / `lte`)
  3. neither → today (UTC)
- Money fields are returned as fixed-point strings (`Decimal.toFixed(2)`) to avoid float drift.
- `totalEmptyJarsOnHold` is sourced from `Customer.jarBalance` (the authoritative running counter maintained by delivery writes and manual adjustments) summed across all customers under the seller — it represents the total jars currently held by customers.

## Endpoints

### GET `/seller/dashboard`
Summary metrics for the seller.

**Request**
```http
GET /seller/dashboard?date=2026-05-07
Authorization: Bearer <SELLER_JWT>
```

**Response 200**
```json
{
  "range": "2026-05-07",
  "totalCustomersServed": 38,
  "skippedCustomers": 2,
  "totalJarsDelivered": 76,
  "emptyJarsCollected": 71,
  "accessoriesSold": 4,
  "jarsRevenue": "2280.00",
  "cashSales": "560.00",
  "billSales": "120.00",
  "paymentsCollected": "1500.00",
  "totalIncome": "2840.00",
  "totalEmptyJarsOnHold": 23
}
```

**Errors**
- `400 Bad Request` — invalid `date` / `from` / `to`.
