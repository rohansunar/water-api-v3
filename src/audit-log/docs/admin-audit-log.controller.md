# Admin Audit Log Controller

Base path: `/admin/audit-logs`
Role required: `ADMIN`

## Business / Feature Logic
- Cross-seller paginated view of every audit event written by the platform.
- Same filters as the seller view, plus an additional `sellerId` filter to scope to a single seller.
- Useful for ops review (e.g. "what did seller X delete this week", "every adjustment to a given delivery").

## Endpoints

### GET `/admin/audit-logs`
Paginated, filtered list of audit events across all sellers.

**Request**
```http
GET /admin/audit-logs?sellerId=...&entityType=SALE&action=DELETED&from=2026-05-01&to=2026-05-07&page=1&pageSize=20
Authorization: Bearer <ADMIN_JWT>
```

Optional filters:
- `sellerId`: scope to a single seller
- `entityType`: `DELIVERY` | `SALE`
- `action`: `CREATED` | `UPDATED` | `DELETED`
- `entityId`: UUID of a specific delivery / sale
- `period`: `week` | `month` (with optional `periodOf=YYYY-MM-DD`)
- `from`, `to`: ISO date strings (custom range)
- `page`, `pageSize`: pagination

**Response 200** — same shape as `/seller/audit-logs` (each row carries the seller relation).
