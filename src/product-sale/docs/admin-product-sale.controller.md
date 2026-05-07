# Admin Product Sale Controller

Base path: `/admin/product-sales`
Role required: `ADMIN`

## Business / Feature Logic
- Read-only paginated admin view across all sellers' product sales (`Sale` table).
- Pagination via `utils/pagination.util.ts` (`page`, `pageSize`; `pageSize` capped at 100).
- Date filter modes: single `date` or `from`/`to` range (range is ignored when `date` is set).
- Filters: `sellerId`, `customerId`, `riderId`, `productId`, `paymentType`.
- Eager-loads light relations (product, customer, rider, seller).

## Endpoints

### GET `/admin/product-sales`
Paginated, filtered list of sales across **all** sellers.

**Request**
```http
GET /admin/product-sales?page=1&pageSize=20&sellerId=...&from=2026-05-01&to=2026-05-07&paymentType=BILL
Authorization: Bearer <ADMIN_JWT>
```

**Response 200**
```json
{
  "data": [
    {
      "id": "s1...",
      "date": "2026-05-07T08:21:00.000Z",
      "quantity": 2,
      "unitPrice": "150.00",
      "totalAmount": "300.00",
      "paymentType": "BILL",
      "product": { "id": "p1...", "name": "Hand Pump" },
      "customer": { "id": "9a1d...", "name": "Ravi Kumar", "phone": "+919812345678" },
      "rider": { "id": "f4e8...", "name": "Mohan", "phone": "+919876543210" },
      "seller": { "id": "1d5d...", "businessName": "Acme Water", "ownerName": "Anita" }
    }
  ],
  "page": 1,
  "pageSize": 20,
  "total": 215,
  "totalPages": 11
}
```
