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
  { "id": "p1...", "sellerId": "1d5d...", "name": "Hand Pump", "description": "Manual pump for 20L jars", "price": "150.00", "images": [], "isActive": true, "createdAt": "2026-04-01T00:00:00.000Z" }
]
```

---

### GET `/seller/products/:id`
Fetch a single product (must be owned by the seller).

**Response 200**
```json
{ "id": "p1...", "sellerId": "1d5d...", "name": "Hand Pump", "description": "Manual pump for 20L jars", "price": "150.00", "images": [], "isActive": true, "createdAt": "2026-04-01T00:00:00.000Z" }
```

**Errors**
- `404 Not Found` — product not owned by seller.

---

### POST `/seller/products`
Create a product.

**Request**
```json
{ "name": "Hand Pump", "description": "Manual pump for 20L jars", "price": 150 }
```

**Response 201** — created `Product`.

---

### PATCH `/seller/products/:id`
Update a product.

**Request**
```json
{ "description": "Updated description", "price": 160, "isActive": true }
```

---

### PATCH `/seller/products/:id/toggle-active`
Toggle `isActive` for a product owned by the seller.

**Response 200** — updated `Product`.

**Errors**
- `404 Not Found` — product not owned by seller.

---

### DELETE `/seller/products/:id`
Deactivate (sets `isActive = false`).

**Errors**
- `404 Not Found` — product not owned by seller.

---

### POST `/seller/products/:id/images`
Upload product images (max 5 images, JPG/PNG only, max 10MB each).

**Request** (`multipart/form-data`)
- Field name: `files` (repeat for multiple files)

**Response 201**
```json
[
  {
    "path": "seller/<sellerId>/products/<productId>/<uuid>.jpg",
    "publicUrl": "https://<project>.supabase.co/storage/v1/object/public/<bucket>/seller/<sellerId>/products/<productId>/<uuid>.jpg"
  }
]
```

Notes:
- Uploaded images are persisted in `Product.images` as JSON items:
  `{ "path": "...", "publicUrl": "..." }`.

---

### DELETE `/seller/products/:id/images`
Delete a single product image (removes from Supabase bucket and from `Product.images`).

**Request**
```json
{ "path": "seller/<sellerId>/products/<productId>/<uuid>.jpg" }
```

**Response 200** — updated `Product`.
