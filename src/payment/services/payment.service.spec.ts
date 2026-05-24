import { BadRequestException } from '@nestjs/common';
import { PaymentMethod, Prisma } from '@prisma/client';
import { PaymentService } from './payment.service';
import type { PrismaService } from '../../prisma/services/prisma.service';

/**
 * Focus of these tests:
 *  1. digital methods must carry a `transactionId`
 *  2. a payment against an already fully paid invoice is rejected
 *  3. ONLY an invoice payment decrements `Customer.balance` by `amount`
 *     (covering partial / exact / over-payment) inside one transaction;
 *     a payment with no `invoiceId` leaves the balance untouched.
 */
describe('PaymentService.record', () => {
  const makeSut = () => {
    // `tx` is the transactional client handed to the $transaction callback.
    const tx = {
      payment: { create: jest.fn().mockResolvedValue({ id: 'pay1' }) },
      customer: { update: jest.fn().mockResolvedValue({}) },
      invoice: {
        findUnique: jest.fn().mockResolvedValue(null),
        update: jest.fn().mockResolvedValue({}),
      },
    };
    const prisma = {
      customer: { findFirst: jest.fn().mockResolvedValue({ id: 'c1' }) },
      invoice: { findFirst: jest.fn().mockResolvedValue({ id: 'inv1' }) },
      $transaction: jest.fn((cb: (t: typeof tx) => unknown) => cb(tx)),
    } as unknown as PrismaService;

    return { sut: new PaymentService(prisma), prisma, tx };
  };

  it('rejects a digital payment with no transactionId', async () => {
    const { sut } = makeSut();

    await expect(
      sut.record('s1', {
        customerId: 'c1',
        amount: 100,
        method: PaymentMethod.UPI,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a payment against an already fully paid invoice and stores nothing', async () => {
    const { sut, prisma, tx } = makeSut();
    (prisma.invoice.findFirst as jest.Mock).mockResolvedValue({
      id: 'inv1',
      paidAt: new Date('2026-05-01T00:00:00.000Z'),
    });

    await expect(
      sut.record('s1', { customerId: 'c1', invoiceId: 'inv1', amount: 100 }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(tx.payment.create).not.toHaveBeenCalled();
    expect(tx.customer.update).not.toHaveBeenCalled();
  });

  it('allows a payment against an invoice that is not yet fully paid', async () => {
    const { sut, prisma, tx } = makeSut();
    (prisma.invoice.findFirst as jest.Mock).mockResolvedValue({
      id: 'inv1',
      paidAt: null,
    });

    await sut.record('s1', {
      customerId: 'c1',
      invoiceId: 'inv1',
      amount: 100,
    });

    expect(tx.payment.create).toHaveBeenCalledTimes(1);
  });

  it('allows a CASH payment without a transactionId', async () => {
    const { sut, tx } = makeSut();

    await sut.record('s1', { customerId: 'c1', amount: 100 });

    expect(tx.payment.create).toHaveBeenCalledTimes(1);
  });

  it('decrements customer balance by the exact amount paid (invoice payment)', async () => {
    const { sut, tx } = makeSut();

    await sut.record('s1', {
      customerId: 'c1',
      invoiceId: 'inv1',
      amount: 250.5,
    });

    const arg = tx.customer.update.mock.calls[0][0];
    expect(arg.where).toEqual({ id: 'c1' });
    expect(arg.data.balance.decrement.toString()).toBe('250.5');
  });

  it('handles over-payment on an invoice: balance is still decremented by full amount (goes negative as credit)', async () => {
    const { sut, tx } = makeSut();

    // Customer owed 100 but pays 500 — decrement by 500, balance → -400.
    await sut.record('s1', {
      customerId: 'c1',
      invoiceId: 'inv1',
      amount: 500,
      method: PaymentMethod.BANK_TRANSFER,
      transactionId: 'NEFT-12345',
    });

    expect(tx.customer.update.mock.calls[0][0].data.balance.decrement).toEqual(
      new Prisma.Decimal(500),
    );
  });

  it('does NOT touch the customer balance for a payment with no invoiceId', async () => {
    const { sut, tx } = makeSut();

    await sut.record('s1', { customerId: 'c1', amount: 250.5 });

    expect(tx.payment.create).toHaveBeenCalledTimes(1);
    expect(tx.customer.update).not.toHaveBeenCalled();
  });

  it('writes the payment and the invoice balance update through the same transaction', async () => {
    const { sut, prisma, tx } = makeSut();

    await sut.record('s1', { customerId: 'c1', invoiceId: 'inv1', amount: 10 });

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.payment.create).toHaveBeenCalledTimes(1);
    expect(tx.customer.update).toHaveBeenCalledTimes(1);
  });
});

/**
 * Phase 5 — `Customer.jarBalance` reconciliation on full settlement.
 *
 * Contract:
 *  - The decrement runs ONLY when this payment crosses the line from
 *    "owed" to "fully paid" (i.e. the same condition that sets `paidAt`).
 *  - The amount decremented is the FROZEN `Invoice.jarsReturned` snapshot,
 *    not a fresh aggregation — so a delivery edited after the invoice was
 *    cut cannot retroactively change it.
 *  - `jarsReturned === 0` is a silent no-op (no UPDATE emitted).
 *  - A payment with no `invoiceId` cannot trigger this path at all.
 *
 * See docs/jar-balance-implementation-phases.plan.md §Phase 5.
 */
describe('PaymentService.record Phase 5 jarBalance reconciliation', () => {
  // Local helper — same shape as the top-level one, but lets each test
  // configure the invoice that `markInvoiceIfFullyPaid` will see.
  const makeSutWithInvoice = (markInvoice: {
    id: string;
    customerId: string;
    totalAmount: Prisma.Decimal;
    paidAt: Date | null;
    jarsReturned: number;
    payments: { amount: Prisma.Decimal }[];
  }) => {
    const tx = {
      payment: { create: jest.fn().mockResolvedValue({ id: 'pay1' }) },
      customer: { update: jest.fn().mockResolvedValue({}) },
      invoice: {
        findUnique: jest.fn().mockResolvedValue(markInvoice),
        update: jest.fn().mockResolvedValue({}),
      },
    };
    const prisma = {
      customer: { findFirst: jest.fn().mockResolvedValue({ id: 'c1' }) },
      invoice: {
        findFirst: jest.fn().mockResolvedValue({ id: 'inv1', paidAt: null }),
      },
      $transaction: jest.fn((cb: (t: typeof tx) => unknown) => cb(tx)),
    } as unknown as PrismaService;

    return { sut: new PaymentService(prisma), tx };
  };

  it('decrements Customer.jarBalance by jarsReturned when a single payment fully settles the invoice', async () => {
    const { sut, tx } = makeSutWithInvoice({
      id: 'inv1',
      customerId: 'c1',
      totalAmount: new Prisma.Decimal(1000),
      paidAt: null,
      jarsReturned: 3,
      // Pre-existing payments + this one (1000) cover totalAmount.
      payments: [{ amount: new Prisma.Decimal(1000) }],
    });

    await sut.record('s1', {
      customerId: 'c1',
      invoiceId: 'inv1',
      amount: 1000,
    });

    // Two customer.update calls: (1) balance decrement on the payment row,
    // (2) jarBalance decrement on full settlement.
    expect(tx.customer.update).toHaveBeenCalledTimes(2);
    const jarUpdate = tx.customer.update.mock.calls[1][0];
    expect(jarUpdate.where).toEqual({ id: 'c1' });
    expect(jarUpdate.data.jarBalance).toEqual({ decrement: 3 });

    // paidAt is flipped in the same flow.
    expect(tx.invoice.update).toHaveBeenCalledTimes(1);
    expect(tx.invoice.update.mock.calls[0][0].data.paidAt).toBeInstanceOf(Date);
  });

  it('does NOT touch jarBalance on a partial payment (invoice still unpaid)', async () => {
    const { sut, tx } = makeSutWithInvoice({
      id: 'inv1',
      customerId: 'c1',
      totalAmount: new Prisma.Decimal(1000),
      paidAt: null,
      jarsReturned: 3,
      // Only 400 paid so far — well below total.
      payments: [{ amount: new Prisma.Decimal(400) }],
    });

    await sut.record('s1', {
      customerId: 'c1',
      invoiceId: 'inv1',
      amount: 400,
    });

    // Exactly one customer.update — the balance decrement. No jar move.
    expect(tx.customer.update).toHaveBeenCalledTimes(1);
    const onlyCall = tx.customer.update.mock.calls[0][0];
    expect(onlyCall.data).not.toHaveProperty('jarBalance');
    expect(tx.invoice.update).not.toHaveBeenCalled();
  });

  it('moves jarBalance only on the second of two partial payments that together cover the invoice', async () => {
    // First payment — 400 of 1000.
    const first = makeSutWithInvoice({
      id: 'inv1',
      customerId: 'c1',
      totalAmount: new Prisma.Decimal(1000),
      paidAt: null,
      jarsReturned: 5,
      payments: [{ amount: new Prisma.Decimal(400) }],
    });
    await first.sut.record('s1', {
      customerId: 'c1',
      invoiceId: 'inv1',
      amount: 400,
    });
    // After call: one update (balance), no jar move.
    expect(first.tx.customer.update).toHaveBeenCalledTimes(1);
    expect(first.tx.customer.update.mock.calls[0][0].data).not.toHaveProperty(
      'jarBalance',
    );

    // Second payment — 600 more, brings cumulative to 1000.
    const second = makeSutWithInvoice({
      id: 'inv1',
      customerId: 'c1',
      totalAmount: new Prisma.Decimal(1000),
      paidAt: null,
      jarsReturned: 5,
      // Includes prior 400 + this 600 = 1000.
      payments: [
        { amount: new Prisma.Decimal(400) },
        { amount: new Prisma.Decimal(600) },
      ],
    });
    await second.sut.record('s1', {
      customerId: 'c1',
      invoiceId: 'inv1',
      amount: 600,
    });
    // Two updates this time: balance decrement + jarBalance decrement.
    expect(second.tx.customer.update).toHaveBeenCalledTimes(2);
    expect(second.tx.customer.update.mock.calls[1][0].data.jarBalance).toEqual({
      decrement: 5,
    });
  });

  it('skips the jarBalance write when jarsReturned is 0 (no-op fast-path)', async () => {
    const { sut, tx } = makeSutWithInvoice({
      id: 'inv1',
      customerId: 'c1',
      totalAmount: new Prisma.Decimal(500),
      paidAt: null,
      jarsReturned: 0,
      payments: [{ amount: new Prisma.Decimal(500) }],
    });

    await sut.record('s1', {
      customerId: 'c1',
      invoiceId: 'inv1',
      amount: 500,
    });

    // paidAt is still set, but only ONE customer.update happens (balance);
    // no jarBalance write because jarsReturned was zero.
    expect(tx.invoice.update).toHaveBeenCalledTimes(1);
    expect(tx.customer.update).toHaveBeenCalledTimes(1);
    expect(tx.customer.update.mock.calls[0][0].data).not.toHaveProperty(
      'jarBalance',
    );
  });

  it('leaves jarBalance untouched for a payment with no invoiceId', async () => {
    // No invoice path → markInvoiceIfFullyPaid never runs.
    const { sut, tx } = makeSutWithInvoice({
      id: 'inv1',
      customerId: 'c1',
      totalAmount: new Prisma.Decimal(500),
      paidAt: null,
      jarsReturned: 9,
      payments: [{ amount: new Prisma.Decimal(500) }],
    });

    await sut.record('s1', { customerId: 'c1', amount: 250 });

    expect(tx.customer.update).not.toHaveBeenCalled();
    expect(tx.invoice.update).not.toHaveBeenCalled();
    expect(tx.invoice.findUnique).not.toHaveBeenCalled();
  });
});
