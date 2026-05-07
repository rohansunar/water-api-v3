# Admin DeliveryDayAndArea Controller

Base path: `/admin/delivery-days-and-areas`
Role required: `ADMIN`

## Business / Feature Logic
- Admin CRUD across **all** sellers' delivery day-and-area buckets.
- Reuses the same `(sellerId, name)` uniqueness rule.
- The list endpoint is currently unpaginated (admin uses filters by seller).

## Endpoints

### GET `/admin/delivery-days-and-areas`
Filterable list across all sellers.

**Request**
```http
GET /admin/delivery-days-and-areas?sellerId=...&isActive=true
Authorization: Bearer <ADMIN_JWT>
```

**Response 200**
```json
[
  { "id": "5b22...", "sellerId": "1d5d...", "name": "Mon-Wed-Fri / Sector 7", "isActive": true, "createdAt": "2026-04-01T00:00:00.000Z" }
]
```

---

### GET `/admin/delivery-days-and-areas/:id`
Fetch one.

---

### POST `/admin/delivery-days-and-areas`
Create on behalf of any seller.

**Request**
```json
{ "sellerId": "1d5d...", "name": "Mon-Wed-Fri / Sector 7" }
```

---

### PATCH `/admin/delivery-days-and-areas/:id`
Update name / `isActive`.

---

### DELETE `/admin/delivery-days-and-areas/:id`
Soft-delete.
