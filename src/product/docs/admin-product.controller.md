# Admin Product Controller

Base path: `/admin/products`
Role required: `ADMIN`

## Business / Feature Logic
- Read-only paginated admin view across all sellers' products.
- Pagination via `utils/pagination.util.ts` (`page`, `pageSize`; `pageSize` capped at 100).
- Filterable by `sellerId`, `isActive`, and case-insensitive `search` on product name.
- Eager-loads a light `seller` snippet for admin display.

## Endpoints

### GET `/admin/products`
Paginated, filtered list across all sellers.

**Request**
```http
GET /admin/products?page=1&pageSize=20&sellerId=...&isActive=true&search=pump
Authorization: Bearer <ADMIN_JWT>
```

**Query params**
| param | type | notes |
|---|---|---|
| `page` | int ≥ 1 | default 1 |
| `pageSize` | int 1..100 | default 20 |
| `sellerId` | uuid | optional |
| `isActive` | boolean | optional |
| `search` | string | name contains, case-insensitive |

**Response 200**
```json
{
  "data": [
    {
      "id": "p1...",
      "name": "Hand Pump",
      "price": "150.00",
      "isActive": true,
      "createdAt": "2026-04-01T00:00:00.000Z",
      "seller": { "id": "1d5d...", "businessName": "Acme Water", "ownerName": "Anita", "phone": "+919811111111" }
    }
  ],
  "page": 1,
  "pageSize": 20,
  "total": 87,
  "totalPages": 5
}
```
