# Database Integration Tests

## Overview

Database integration tests validate real database operations without hitting the production database. Tests use a separate PostgreSQL instance on port 5433.

## Setup

### 1. Start the test database

```bash
docker-compose -f tests/docker/docker-compose.test.yml up -d
```

### 2. Run integration tests

```bash
npm run test:db
```

This runs `jest --config ./test/jest-db.json` which uses the test database.

## Configuration

- **Test database URL**: `postgresql://test_user:test_password@localhost:5433/water_v3_test`
- **Environment file**: `.env.test` (uses `DATABASE_URL` for test-specific config)
- **Jest config**: `tests/jest-db.json`

## Test Isolation

Each test file:
1. Connects to the test database
2. Truncates all tables before each test (via `cleanDatabase`)
3. Runs test operations
4. Disconnects after all tests complete

This ensures tests never affect each other and never touch production data.

## Directory Structure

```
tests/
├── db/                          # Database integration tests
│   ├── customer-db.spec.ts       # Customer model tests
│   └── delivery-db.spec.ts       # Delivery model tests
├── factories/                   # Test data factories
│   └── test.factory.ts          # Seller, Customer, Area factories
├── helpers/                     # Test utilities
│   └── prisma-cleanup.ts       # Database cleaning helper
├── setup/                       # Jest setup/teardown
│   ├── global-setup.ts         # Runs before all tests (migrations)
│   ├── global-teardown.ts      # Runs after all tests
│   └── jest.setup.ts           # Per-test setup
├── docker/
│   └── docker-compose.test.yml   # Test PostgreSQL container
├── jest-db.json                 # Jest config for DB tests
└── .env.test                   # Test environment variables
```