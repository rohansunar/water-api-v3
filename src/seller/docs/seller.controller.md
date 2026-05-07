# Seller Controller

Base path: `/seller`
Role required: `SELLER` (auth endpoints are public)

## Business / Feature Logic
- Sellers authenticate via **phone + OTP** (no password). OTP is delivered via the `OtpService`.
- `verifyOtp` upserts the seller row by phone — first-time login auto-creates an active seller account, returning the JWT immediately.
- An inactive seller (`isActive = false`) cannot request or verify an OTP.
- A successful verify updates `lastLogin` and signs a JWT with role `SELLER`.
- Profile update accepts a partial payload; `expiryDate` is parsed to `Date` if present.

## Endpoints

### POST `/seller/auth/request-otp` — Public
Issue an OTP for a seller's phone.

**Request**
```json
{ "phone": "+919812345678" }
```

**Response 200**
```json
{ "message": "OTP sent", "phone": "+919812345678" }
```

**Errors**
- `401 Unauthorized` — seller exists but is inactive.

---

### POST `/seller/auth/verify-otp` — Public
Verify OTP and obtain JWT (auto-creates seller if first time).

**Request**
```json
{ "phone": "+919812345678", "code": "482917" }
```

**Response 200**
```json
{
  "accessToken": "eyJhbGciOi...",
  "seller": {
    "id": "1d5d...",
    "phone": "+919812345678",
    "businessName": null,
    "ownerName": null,
    "planType": "TRIAL",
    "isActive": true,
    "lastLogin": "2026-05-07T09:42:15.123Z"
  }
}
```

**Errors**
- `401 Unauthorized` — invalid/expired/over-attempt OTP, or seller inactive.

---

### GET `/seller/me`
Return the authenticated seller's profile.

**Response 200** — same shape as `verifyOtp.seller`.

---

### PATCH `/seller/me`
Update the seller's own profile (any subset of fields).

**Request**
```json
{
  "businessName": "Acme Water",
  "ownerName": "Anita",
  "address": "Plot 12, Sector 7",
  "state": "Maharashtra",
  "pincode": "400001",
  "country": "IN",
  "expiryDate": "2027-05-01"
}
```

**Response 200** — updated seller profile.
