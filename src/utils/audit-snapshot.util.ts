import { Delivery, Sale } from '@prisma/client';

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
  platformFeePct: string;
  platformFeeAmount: string;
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
  platformFeePct: string;
  platformFeeAmount: string;
}

export function deliverySnapshot(d: Delivery): DeliverySnapshot {
  return {
    id: d.id,
    sellerId: d.sellerId,
    customerId: d.customerId,
    riderId: d.riderId,
    deliveryDate: d.deliveryDate.toISOString().slice(0, 10),
    quantity: d.quantity,
    emptyReturned: d.emptyReturned,
    isSkipped: d.isSkipped,
    unitPrice: d.unitPrice.toFixed(2),
    platformFeePct: d.platformFeePct.toFixed(2),
    platformFeeAmount: d.platformFeeAmount.toFixed(2),
  };
}

export function saleSnapshot(s: Sale): SaleSnapshot {
  return {
    id: s.id,
    sellerId: s.sellerId,
    customerId: s.customerId,
    riderId: s.riderId,
    productId: s.productId,
    date: s.date.toISOString(),
    quantity: s.quantity,
    unitPrice: s.unitPrice.toFixed(2),
    totalAmount: s.totalAmount.toFixed(2),
    paymentType: s.paymentType,
    platformFeePct: s.platformFeePct.toFixed(2),
    platformFeeAmount: s.platformFeeAmount.toFixed(2),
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
