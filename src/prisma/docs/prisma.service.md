# Prisma Module

## Purpose
Provides a singleton `PrismaService` (extends `PrismaClient`) backed by the `@prisma/adapter-pg` driver.

## Business / Feature Logic
- Registered as a `@Global()` Nest module so any module can inject `PrismaService` without re-importing.
- `onModuleInit` opens the connection on app boot; `onModuleDestroy` closes it on shutdown.
- Logging level switches based on `NODE_ENV`: `warn` + `error` in development, `error` only otherwise.
- Connection string is read from `DATABASE_URL`.

## Endpoints
This module exposes **no HTTP endpoints**. It is an infrastructure provider.

## Consumers
All feature services (`AdminService`, `SellerService`, `CustomerService`, `DeliveryService`, `InvoiceService`, etc.) inject `PrismaService` for data access.
