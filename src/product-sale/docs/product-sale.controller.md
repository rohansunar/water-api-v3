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

## Endpoints

### GET `/seller/product-sales`
List sales (filterable).

**Request**
```http
GET /seller/product-sales?date=2026-05-07&customerId=...&paymentType=CASH
Authorization: Bearer <SELLER_JWT>
```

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
