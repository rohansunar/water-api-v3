# Admin Seller Controller

Base path: `/admin/sellers`
Role required: `ADMIN`

## Business / Feature Logic
- Read-only paginated admin view of all sellers in the system.
- Pagination via `utils/pagination.util.ts` (`page`, `pageSize`; `pageSize` capped at 100).
- Filters: `isActive`, free-text `search` across `businessName`, `ownerName`, `phone`, `email` (case-insensitive `contains`).
- Returns full `Seller` rows (no soft-redaction yet).

## Endpoints

### GET `/admin/sellers`
Paginated, filtered list of all sellers.

**Request**
```http
GET /admin/sellers?page=1&pageSize=20&isActive=true&search=acme
Authorization: Bearer <ADMIN_JWT>
```

**Query params**
| param | type | notes |
|---|---|---|
| `page` | int ≥ 1 | default 1 |
| `pageSize` | int 1..100 | default 20 |
| `isActive` | boolean | optional |
| `search` | string | matches businessName / ownerName / phone / email |

**Response 200**
```json
{
  "data": [
    {
      "id": "1d5d...",
      "phone": "+919811111111",
      "email": "owner@acmewater.test",
      "businessName": "Acme Water",
      "ownerName": "Anita",
      "planType": "TRIAL",
      "expiryDate": null,
      "isActive": true,
      "lastLogin": "2026-05-07T09:42:15.123Z",
      "createdAt": "2026-04-01T00:00:00.000Z"
    }
  ],
  "page": 1,
  "pageSize": 20,
  "total": 14,
  "totalPages": 1
}
```
