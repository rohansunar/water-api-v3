# Admin Delivery Controller

Base path: `/admin/deliveries`
Role required: `ADMIN`

## Business / Feature Logic
- Read-only admin view across all sellers' deliveries.
- Supports pagination (`page`, `pageSize`) with `pageSize` capped at 100 (see `utils/pagination.util.ts`).
- Filterable by seller, customer, rider, delivery day-and-area, and either a single `date` or a `from`/`to` range.
- Eager-loads light relations (customer, rider, seller) for admin display.

## Endpoints

### GET `/admin/deliveries`
Paginated, filtered list of deliveries across **all** sellers.

**Request**
```http
GET /admin/deliveries?page=1&pageSize=20&sellerId=...&date=2026-05-07
Authorization: Bearer <ADMIN_JWT>
```

**Query params**
| param | type | notes |
|---|---|---|
| `page` | int ≥ 1 | default 1 |
| `pageSize` | int 1..100 | default 20 |
| `sellerId` | uuid | optional |
| `customerId` | uuid | optional |
| `riderId` | uuid | optional |
| `deliveryDayAndAreaId` | uuid | optional (filters via customer) |
| `date` | ISO date | one specific day |
| `from` / `to` | ISO date | range (used when `date` not given) |

**Response 200**
```json
{
  "data": [
    {
      "id": "8f5c3...",
      "date": "2026-05-07T00:00:00.000Z",
      "quantity": 2,
      "emptyReturned": 2,
      "isSkipped": false,
      "unitPrice": "30.00",
      "customer": { "id": "9a1d...", "name": "Ravi Kumar", "phone": "+919812345678", "deliveryDayAndAreaId": "5b22..." },
      "rider": { "id": "f4e8...", "name": "Mohan", "phone": "+919876543210" },
      "seller": { "id": "1d5d...", "businessName": "Acme Water", "ownerName": "Anita" }
    }
  ],
  "page": 1,
  "pageSize": 20,
  "total": 137,
  "totalPages": 7
}
```
