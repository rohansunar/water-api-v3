# Audit Log Controller (Seller)

Base path: `/seller/audit-logs`
Role required: `SELLER`

## Business / Feature Logic
- Records every `CREATED`, `UPDATED`, and `DELETED` event on the seller's `Delivery` and `Sale` rows.
- Each event captures `actorRole`, `actorId`, the entity snapshot, and (for updates) a `before/after` diff.
- Sellers can review their own activity history, filtered by entity type, action, entity id, or time range.
- `period=week|month` (with optional `periodOf`) is supported alongside `from`/`to`.

## Endpoints

### GET `/seller/audit-logs`
Paginated, filtered list of audit events for the authenticated seller.

**Request**
```http
GET /seller/audit-logs?entityType=DELIVERY&action=UPDATED&period=week&page=1&pageSize=20
Authorization: Bearer <SELLER_JWT>
```

Optional filters:
- `entityType`: `DELIVERY` | `SALE`
- `action`: `CREATED` | `UPDATED` | `DELETED`
- `entityId`: UUID of a specific delivery / sale
- `period`: `week` | `month` (with optional `periodOf=YYYY-MM-DD`)
- `from`, `to`: ISO date strings (custom range)
- `page`, `pageSize`: pagination

**Response 200**
```json
{
  "data": [
    {
      "id": "log1...",
      "sellerId": "1d5d...",
      "entityType": "DELIVERY",
      "entityId": "9c1a...",
      "action": "UPDATED",
      "actorRole": "SELLER",
      "actorId": "1d5d...",
      "snapshot": {
        "id": "9c1a...",
        "quantity": 4,
        "emptyReturned": 4,
        "isSkipped": false,
        "unitPrice": "32.00",
        "platformFeePct": "5.00",
        "platformFeeAmount": "6.40"
      },
      "changes": {
        "quantity": { "before": 2, "after": 4 },
        "platformFeeAmount": { "before": "3.20", "after": "6.40" }
      },
      "createdAt": "2026-05-07T08:21:00.000Z",
      "seller": { "id": "1d5d...", "businessName": "Acme Water", "ownerName": "Anita" }
    }
  ],
  "page": 1,
  "pageSize": 20,
  "total": 142,
  "totalPages": 8
}
```
