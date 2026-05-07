# Product Controller (Seller)

Base path: `/seller/products`
Role required: `SELLER`

## Business / Feature Logic
- Products are accessory items (non-jar) the seller can record sales for (e.g. dispenser, jar caps, bottles).
- Each product belongs to one seller.
- Listing returns active first, then alphabetical.
- "Delete" is a soft-deactivate (`isActive = false`) so historical sales remain valid.

## Endpoints

### GET `/seller/products`
List the seller's products (active first).

**Response 200**
```json
[
  { "id": "p1...", "sellerId": "1d5d...", "name": "Hand Pump", "price": "150.00", "isActive": true, "createdAt": "2026-04-01T00:00:00.000Z" }
]
```

---

### POST `/seller/products`
Create a product.

**Request**
```json
{ "name": "Hand Pump", "price": 150 }
```

**Response 201** — created `Product`.

---

### PATCH `/seller/products/:id`
Update a product.

**Request**
```json
{ "price": 160, "isActive": true }
```

---

### DELETE `/seller/products/:id`
Deactivate (sets `isActive = false`).

**Errors**
- `404 Not Found` — product not owned by seller.
