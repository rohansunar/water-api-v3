export default async function globalTeardown(): Promise<void> {
  // Cleanup is handled by cleanDatabase() in beforeEach hooks
  // The test database schema persists for faster subsequent runs
}
