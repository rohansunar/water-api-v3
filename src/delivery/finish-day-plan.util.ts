// finish-day-plan.util — pure helpers shared by the Preview, Confirm and
// chunk-worker code paths (Phase 1 Preview→Confirm).
//
// WHY pull these out: the preview-hash and override-merge logic must behave
// IDENTICALLY in three places — the preview endpoint (produces the hash), the
// confirm endpoint (re-derives the hash for the staleness check + persists
// overrides) and the worker's buildDeliveryRow (applies overrides). Keeping
// them as side-effect-free functions makes that contract testable without a
// DB, Redis or Nest context.

import { createHash } from 'crypto';

// One seller-chosen override for a single customer. Only the fields the seller
// actually changed are present; everything else falls back to the default.
export interface FinishDayOverride {
  customerId: string;
  quantity?: number;
  emptyReturned?: number;
  isSkipped?: boolean;
}

// Phase 1 only resolves from the customer default. Phase 2 introduces
// LAST_DELIVERED / SUBSCRIPTION / FALLBACK — kept here so the contract is
// stable for the client.
export type PreviewSource =
  | 'CUSTOMER_DEFAULT'
  | 'LAST_DELIVERED'
  | 'SUBSCRIPTION'
  | 'FALLBACK';

export type PreviewConfidence = 'HIGH' | 'LOW';

export interface ResolvedDeliveryPlan {
  quantity: number;
  emptyReturned: number;
  isSkipped: boolean;
}

/**
 * The single source of truth for "what row does this customer get".
 *
 * - No override            → default qty, emptyReturned = qty, not skipped
 *                            (identical to legacy finish-day behaviour).
 * - override.isSkipped     → quantity 0, emptyReturned defaults to 0.
 * - otherwise              → quantity = override.quantity ?? default,
 *                            emptyReturned = override.emptyReturned ?? quantity.
 */
export function resolveDeliveryPlan(
  defaultQuantity: number,
  override?: FinishDayOverride,
): ResolvedDeliveryPlan {
  if (!override) {
    return {
      quantity: defaultQuantity,
      emptyReturned: defaultQuantity,
      isSkipped: false,
    };
  }

  if (override.isSkipped) {
    return {
      quantity: 0,
      emptyReturned: override.emptyReturned ?? 0,
      isSkipped: true,
    };
  }

  const quantity = override.quantity ?? defaultQuantity;
  return {
    quantity,
    emptyReturned: override.emptyReturned ?? quantity,
    isSkipped: false,
  };
}

function isOverrideEffective(o: FinishDayOverride): boolean {
  return (
    o.isSkipped === true ||
    typeof o.quantity === 'number' ||
    typeof o.emptyReturned === 'number'
  );
}

/**
 * Defensively turn the persisted jsonb (or an inbound DTO array) into a
 * customerId → override map. Malformed / empty / non-effective entries are
 * dropped so the worker never trusts arbitrary jsonb shapes. Last entry for a
 * given customerId wins.
 */
export function parseOverrides(
  raw: unknown,
): Map<string, FinishDayOverride> {
  const map = new Map<string, FinishDayOverride>();
  if (!Array.isArray(raw)) return map;

  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as Record<string, unknown>;
    if (typeof e.customerId !== 'string' || e.customerId.length === 0) continue;

    const override: FinishDayOverride = { customerId: e.customerId };
    if (typeof e.quantity === 'number' && Number.isFinite(e.quantity)) {
      override.quantity = Math.max(0, Math.trunc(e.quantity));
    }
    if (
      typeof e.emptyReturned === 'number' &&
      Number.isFinite(e.emptyReturned)
    ) {
      override.emptyReturned = Math.max(0, Math.trunc(e.emptyReturned));
    }
    if (typeof e.isSkipped === 'boolean') {
      override.isSkipped = e.isSkipped;
    }

    if (isOverrideEffective(override)) map.set(override.customerId, override);
  }

  return map;
}

/**
 * Normalize an inbound overrides array before persisting: drop no-op entries
 * and dedupe by customerId (keeps the stored jsonb minimal).
 */
export function normalizeOverrides(
  overrides?: FinishDayOverride[],
): FinishDayOverride[] {
  if (!overrides?.length) return [];
  return Array.from(parseOverrides(overrides).values());
}

/**
 * Stable preview hash: SHA-256 over the sorted [customerId, defaultQuantity]
 * pairs plus the delivery date and the row count. Confirm recomputes this from
 * the CURRENT targeting set; a mismatch means the plan went stale (a customer
 * was added/removed/edited between preview and confirm).
 */
export function computePreviewHash(input: {
  deliveryDate: string;
  pairs: Array<[string, number]>;
}): string {
  const sorted = [...input.pairs].sort((a, b) =>
    a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0,
  );
  const payload = JSON.stringify({
    deliveryDate: input.deliveryDate,
    count: sorted.length,
    pairs: sorted,
  });
  return createHash('sha256').update(payload).digest('hex');
}
