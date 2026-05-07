# Admin Controller

Base path: `/admin`
Role required: `ADMIN`

## Business / Feature Logic
- Admin auth uses **username + password** (PBKDF2 verified by `admin-password.util.ts`).
- A successful login updates `lastLogin` and returns a JWT access token signed with role `ADMIN`.
- All non-public admin endpoints require the JWT and the `ADMIN` role (enforced by `RolesGuard`).
- The `Admin` model has no soft-delete; access is gated by `isActive` flag.

## Endpoints

### POST `/admin/auth/login` — Public
Authenticate an admin and obtain a JWT.

**Request**
```http
POST /admin/auth/login
Content-Type: application/json

{
  "username": "rootadmin",
  "password": "Sup3r-Secret"
}
```

**Response 200**
```json
{
  "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "admin": {
    "id": "1d5d3d7e-1d5e-4f6a-8b9c-0a1b2c3d4e5f",
    "username": "rootadmin",
    "name": "Root Admin",
    "isActive": true,
    "lastLogin": "2026-05-07T09:42:15.123Z"
  }
}
```

**Errors**
- `401 Unauthorized` — invalid credentials or admin disabled.

---

### GET `/admin/me`
Return the currently authenticated admin profile.

**Request**
```http
GET /admin/me
Authorization: Bearer <ADMIN_JWT>
```

**Response 200**
```json
{
  "id": "1d5d3d7e-1d5e-4f6a-8b9c-0a1b2c3d4e5f",
  "username": "rootadmin",
  "name": "Root Admin",
  "isActive": true,
  "lastLogin": "2026-05-07T09:42:15.123Z"
}
```

**Errors**
- `401 Unauthorized` — missing/invalid JWT.
- `404 Not Found` — admin not found.
