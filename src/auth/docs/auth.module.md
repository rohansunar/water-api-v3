# Auth Module

This module is **infrastructure-only** — it contributes guards, decorators, types, and a configured `JwtModule`. It does not own controllers or services and therefore has no `controllers/` or `services/` folder.

## Components

### Types — `auth.types.ts`
- `ADMIN_ROLE` constant + `AdminRole` type
- `AppRole = UserRole | AdminRole` (Prisma `UserRole` is `SELLER | RIDER`)
- `JwtPayload = { sub: string; role: AppRole }`
- `AuthenticatedRequest` — Express `Request` with attached `user: JwtPayload`

### Decorators
- `@CurrentUser()` — pulls `JwtPayload` from the request.
- `@IsPublic()` — opts a route out of auth (used by login/OTP endpoints).
- `@Roles(...AppRole[])` — declares the role(s) allowed on a controller/handler.

### Guards (registered globally via `APP_GUARD`)
- `JwtAuthGuard` — verifies `Authorization: Bearer <jwt>` against `JWT_SECRET`. Skips routes marked `@IsPublic()`.
- `RolesGuard` — runs after `JwtAuthGuard`. Allows public routes through. Else compares `user.role` against the controller/handler `@Roles(...)` metadata. Throws `ForbiddenException('Insufficient role')` on mismatch.

## Configuration
- `JWT_SECRET` — signing key (defaults to `dev-secret-change-me` if not set).
- `JWT_EXPIRES_IN` — token lifetime (defaults to `7d`).

## Endpoints
This module exposes **no HTTP endpoints**. Authentication endpoints live in:
- `POST /admin/auth/login` (see `admin/`)
- `POST /seller/auth/request-otp`, `POST /seller/auth/verify-otp` (see `seller/`)

## Sample auth header
Once a token is obtained, attach it to every protected request:
```http
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

## Sample 403 response (role mismatch)
```json
{
  "statusCode": 403,
  "message": "Insufficient role",
  "error": "Forbidden"
}
```
