// jar-balance.util.ts — single source of truth for Customer.jarBalance deltas.
//
// WHY a dedicated util: every code path that mutates Customer.jarBalance
// (DeliveryService.record/update/remove today; FinishDayChunkService in Phase 3)
// must agree on the same formula. Centralising it here means future bugfixes /
// edge cases land in ONE place, not three.
//
// SIGN CONVENTION (read alongside jar-sale-on-no-empty-return.plan.md):
//   positive → customer now holds MORE jars we want back (delivered > returned)
//   negative → customer returned MORE jars than they took (overage credit)
//   zero     → balanced delivery, or row is marked skipped
//
// The helper is intentionally pure and parameter-shaped (not Prisma-typed) so
// it can be called with either a freshly-built row or a persisted Delivery.

/** Minimal shape needed to compute the jar-balance delta for one delivery row. */
export interface JarBalanceDeliveryInput {
  quantity: number;
  emptyReturned: number;
  isSkipped: boolean;
}

/**
 * Net change in Customer.jarBalance produced by a single delivery row.
 * Skipped rows contribute 0 (no physical movement happened).
 */
export function netJarChange(d: JarBalanceDeliveryInput): number {
  if (d.isSkipped) return 0;
  return d.quantity - d.emptyReturned;
}
