import { Prisma } from '@prisma/client';

export interface DeliverySnapshot {
  id: string;
  sellerId: string;
  customerId: string;
  riderId: string | null;
  deliveryDate: string;
  quantity: number;
  emptyReturned: number;
  isSkipped: boolean;
  unitPrice: string;
  whatsappSentAt?: string | null;
  whatsappMessageId?: string | null;
}

export interface SaleSnapshot {
  id: string;
  sellerId: string;
  customerId: string;
  riderId: string | null;
  productId: string;
  date: string;
  quantity: number;
  unitPrice: string;
  totalAmount: string;
  paymentType: string;
}

export function deliverySnapshot(d: unknown): DeliverySnapshot {
  const row = d as Record<string, unknown>;
  return {
    id: row.id as string,
    sellerId: row.sellerId as string,
    customerId: row.customerId as string,
    riderId: row.riderId as string | null,
    deliveryDate: (row.deliveryDate as Date).toISOString().slice(0, 10),
    quantity: row.quantity as number,
    emptyReturned: row.emptyReturned as number,
    isSkipped: row.isSkipped as boolean,
    unitPrice: (row.unitPrice as Prisma.Decimal).toFixed(),
    whatsappSentAt:
      (row.whatsappSentAt as Date | undefined)?.toISOString() ?? null,
    whatsappMessageId: (row.whatsappMessageId as string | undefined) ?? null,
  };
}

export function saleSnapshot(s: unknown): SaleSnapshot {
  const row = s as Record<string, unknown>;
  return {
    id: row.id as string,
    sellerId: row.sellerId as string,
    customerId: row.customerId as string,
    riderId: row.riderId as string | null,
    productId: row.productId as string,
    date: (row.date as Date).toISOString(),
    quantity: row.quantity as number,
    unitPrice: (row.unitPrice as Prisma.Decimal).toFixed(),
    totalAmount: (row.totalAmount as Prisma.Decimal).toFixed(),
    paymentType: row.paymentType as string,
  };
}

export type FieldDiff<T> = Partial<{
  [K in keyof T]: { before: T[K]; after: T[K] };
}>;

export function diffSnapshot<T extends object>(
  before: T,
  after: T,
): FieldDiff<T> {
  const diff: FieldDiff<T> = {};
  for (const key of Object.keys(after) as (keyof T)[]) {
    if (before[key] !== after[key]) {
      diff[key] = { before: before[key], after: after[key] };
    }
  }
  return diff;
}
