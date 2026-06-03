// This file runs after Jest is configured but before tests run
// Used for database integration tests

if (process.env.NODE_ENV === 'test') {
  process.env.DATABASE_URL =
    process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
}
