// FinishDayPreviewService — Phase 1 Preview→Confirm, READ-ONLY half.
//
// WHY: the seller needs to see exactly what finish-day will record BEFORE the
//      irreversible batch runs, with the risky rows surfaced first. A pure
//      frontend preview can't compute the "no delivery yet" targeting filter,
//      so this lives server-side.
//
// WHAT: reuses the EXACT targeting query from finish-day-chunk.service.ts
//      (active customers in the area with no delivery for the target date),
//      classifies each into auto / needsAttention / outliers, and returns a
//      stable previewHash the confirm step uses for a staleness check.
//
// HOW: NO writes. No BatchJob, no enqueue. One findMany for the plan + one
//      distinct query for "last delivered" hints. Paginated, exceptions-first;
//      page 1 also returns the full exceptions set + summary.

import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/services/prisma.service';
import { dayStart as toDayStart } from '../../utils/date-range.util';
import { FinishDayPreviewDto } from '../dto/finish-day-preview.dto';
import {
  PreviewConfidence,
  PreviewSource,
  computePreviewHash,
} from '../finish-day-plan.util';

const DEFAULT_PREVIEW_LIMIT = 100;

// Phase 1 outlier rule: planned (= default) qty differs from the last
// delivered qty by ≥2×. Phase 2 makes the factor configurable + adds more
// signals; the warning code stays stable for the client.
const OUTLIER_FACTOR = 2;

export interface PreviewCustomer {
  customerId: string;
  name: string;
  plannedQuantity: number;
  plannedEmptyReturned: number;
  plannedSkip: boolean;
  source: PreviewSource;
  lastDeliveredQuantity?: number;
  confidence: PreviewConfidence;
  warnings: string[];
  bucket: 'auto' | 'needsAttention' | 'outliers';
}

export interface FinishDayPreviewResult {
  summary: {
    total: number;
    auto: number;
    needsAttention: number;
    outliers: number;
  };
  previewHash: string;
  paging: {
    skip: number;
    limit: number;
    total: number;
    hasMore: boolean;
  };
  customers: PreviewCustomer[];
  // Present only on page 1 (skip 0): every non-auto customer, so the client
  // can render the "Needs attention" / "Outliers" tabs without paging.
  exceptions?: PreviewCustomer[];
}

@Injectable()
export class FinishDayPreviewService {
  constructor(private readonly prisma: PrismaService) {}

  async preview(
    sellerId: string,
    dto: FinishDayPreviewDto,
  ): Promise<FinishDayPreviewResult> {
    const deliveryDate = this.resolveDeliveryDate(dto.deliveryDate);
    const deliveryDateIso = deliveryDate.toISOString().slice(0, 10);

    // Same targeting predicate as FinishDayChunkService.processChunk.
    const pending = await this.prisma.customer.findMany({
      where: {
        sellerId,
        isActive: true,
        deliveryDayAndAreaId: dto.deliveryDayAndAreaId,
        deliveries: { none: { deliveryDate } },
      },
      select: { id: true, name: true, defaultQuantity: true },
      orderBy: { name: 'asc' },
    });

    const lastMap = await this.lastDeliveredMap(
      sellerId,
      pending.map((c) => c.id),
    );

    const classified = pending.map((c) =>
      this.classify(c, lastMap.get(c.id)),
    );

    // Exceptions first so a paginated client sees the risky rows on page 1.
    const order = { outliers: 0, needsAttention: 1, auto: 2 } as const;
    const ordered = [...classified].sort(
      (a, b) => order[a.bucket] - order[b.bucket],
    );

    const summary = {
      total: classified.length,
      auto: classified.filter((c) => c.bucket === 'auto').length,
      needsAttention: classified.filter((c) => c.bucket === 'needsAttention')
        .length,
      outliers: classified.filter((c) => c.bucket === 'outliers').length,
    };

    const previewHash = computePreviewHash({
      deliveryDate: deliveryDateIso,
      pairs: pending.map((c) => [c.id, c.defaultQuantity]),
    });

    const skip = dto.skip ?? 0;
    const limit = dto.limit ?? DEFAULT_PREVIEW_LIMIT;
    const page = ordered.slice(skip, skip + limit);

    return {
      summary,
      previewHash,
      paging: {
        skip,
        limit,
        total: summary.total,
        hasMore: skip + page.length < summary.total,
      },
      customers: page,
      ...(skip === 0
        ? {
            exceptions: ordered.filter((c) => c.bucket !== 'auto'),
          }
        : {}),
    };
  }

  // PRIVATE HELPERS ----------------------------------------------------------

  // Latest delivered quantity per customer in ONE query. DISTINCT ON
  // (customerId) ordered by deliveryDate DESC → newest row wins. Hint only —
  // never the plan itself in Phase 1.
  private async lastDeliveredMap(
    sellerId: string,
    customerIds: string[],
  ): Promise<Map<string, number>> {
    if (customerIds.length === 0) return new Map();
    const rows = await this.prisma.delivery.findMany({
      where: { sellerId, customerId: { in: customerIds } },
      orderBy: [{ customerId: 'asc' }, { deliveryDate: 'desc' }],
      distinct: ['customerId'],
      select: { customerId: true, quantity: true },
    });
    return new Map(rows.map((r) => [r.customerId, r.quantity]));
  }

  private classify(
    customer: { id: string; name: string; defaultQuantity: number },
    lastDeliveredQuantity?: number,
  ): PreviewCustomer {
    const plannedQuantity = customer.defaultQuantity;
    const warnings: string[] = [];

    // No usable default → the seller must look at this row.
    const hasDefault = plannedQuantity > 0;
    if (!hasDefault) warnings.push('NO_DEFAULT');

    // Outlier: planned qty is ≥2× off the last delivered qty (either way).
    let isOutlier = false;
    if (
      hasDefault &&
      typeof lastDeliveredQuantity === 'number' &&
      lastDeliveredQuantity > 0 &&
      (plannedQuantity >= lastDeliveredQuantity * OUTLIER_FACTOR ||
        plannedQuantity * OUTLIER_FACTOR <= lastDeliveredQuantity)
    ) {
      isOutlier = true;
      warnings.push('OUTLIER_VS_LAST');
    }

    const confidence: PreviewConfidence = hasDefault ? 'HIGH' : 'LOW';
    const bucket: PreviewCustomer['bucket'] = isOutlier
      ? 'outliers'
      : confidence === 'LOW' || warnings.length > 0
        ? 'needsAttention'
        : 'auto';

    return {
      customerId: customer.id,
      name: customer.name,
      plannedQuantity,
      plannedEmptyReturned: plannedQuantity,
      plannedSkip: false,
      source: 'CUSTOMER_DEFAULT',
      ...(typeof lastDeliveredQuantity === 'number'
        ? { lastDeliveredQuantity }
        : {}),
      confidence,
      warnings,
      bucket,
    };
  }

  // Mirrors FinishDayBatchService.resolveDeliveryDate so preview/confirm/legacy
  // all bucket the business date the same way.
  private resolveDeliveryDate(deliveryDate?: string): Date {
    if (deliveryDate) return toDayStart(deliveryDate);
    const now = new Date();
    return new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
    );
  }
}
