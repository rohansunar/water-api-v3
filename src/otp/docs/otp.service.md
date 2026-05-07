# OTP Module

## Purpose
Issues and verifies one-time passwords used by phone-based auth flows for `SELLER` and `RIDER`.

## Business / Feature Logic
- Registered as `@Global()` so any module can inject `OtpService` without re-importing.
- Codes are 6 digits, generated via `randomInt(100000, 1000000)`.
- Stored as an HMAC-SHA256 hash of `${phone}:${role}:${code}` keyed by `OTP_HMAC_SECRET`.
- TTL: **5 minutes** (`OTP_TTL_MINUTES`).
- Max **5 verification attempts** (`OTP_MAX_ATTEMPTS`); each wrong code increments `attempts`.
- A successful verify marks the OTP `consumedAt`.
- In non-production, the issued OTP is logged to the server log (no SMS gateway is integrated yet — see TODO).

## Endpoints
This module exposes **no HTTP endpoints**. It is consumed by `SellerController` (`/seller/auth/request-otp`, `/seller/auth/verify-otp`) and any future `RiderController`.

## Methods
- `issue(phone, role)`: creates a new `OtpCode` row and (in dev) logs the code.
- `verify(phone, role, code)`: validates the latest non-consumed code, throwing `UnauthorizedException` for any failure mode (no record / expired / too many attempts / wrong code) and marking it consumed on success.
