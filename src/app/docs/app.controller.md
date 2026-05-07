# App Controller

Base path: `/`
Role required: none (public)

## Business / Feature Logic
This is the **root** module of the application. Its sole responsibility is:
1. Wire up all feature modules (`AdminModule`, `SellerModule`, `CustomerModule`, `DeliveryModule`, …).
2. Expose a tiny health-check / banner endpoint at `/`.

## Endpoints

### GET `/` — Public
Returns a banner string. Useful as a smoke check that the server is alive.

**Request**
```http
GET /
```

**Response 200**
```text
Running Water Jar API
```

**Notes**
- Marked `@IsPublic()`, so no JWT is required.
- Swagger UI is mounted at `/api` (set up in `main.ts`, not in this controller).
