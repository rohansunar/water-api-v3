import { BadRequestException } from '@nestjs/common';
import { PaymentMethod, Prisma } from '@prisma/client';
import { PaymentService } from './payment.service';
import type { PrismaService } from '../../prisma/services/prisma.service';

/**
 * Focus of these tests:
 *  1. digital methods must carry a `transactionId`
 *  2. a payment automatically flows to outstanding invoices using FIFO
 *  3. credit balance carryover works by applying leftover payment to the latest invoice
 *  4. ALL payments decrement `Customer.balance` by the full `amount`
 */
describe('PaymentService.record', () => {
  const makeSut = () => {
    const tx = {
      payment: { create: jest.fn().mockResolvedValue({ id: 'pay1' }) },
      customer: { update: jest.fn().mockResolvedValue({}) },
      invoice: {
        findUnique: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
        update: jest.fn().mockResolvedValue({}),
      },
    };
    const prisma = {
      customer: { findFirst: jest.fn().mockResolvedValue({ id: 'c1' }) },
      invoice: {
        findFirst: jest.fn().mockResolvedValue({ id: 'inv1' }),
      },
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

  it('does not reject a payment if an invoice is already fully paid, but routes it to the latest invoice as credit', async () => {
    const { sut, prisma, tx } = makeSut();
    const paidInvoice = {
      id: 'inv1',
      totalAmount: new Prisma.Decimal(100),
      paidAt: new Date('2026-05-01T00:00:00.000Z'),
      payments: [{ amount: new Prisma.Decimal(100) }],
    };
    tx.invoice.findMany.mockResolvedValue([]);
    tx.invoice.findFirst.mockResolvedValue(paidInvoice);

    await sut.record('s1', { customerId: 'c1', amount: 100 });

    expect(tx.payment.create).toHaveBeenCalledTimes(1);
    expect(tx.payment.create.mock.calls[0][0].data.invoiceId).toBe('inv1');
    expect(tx.customer.update).toHaveBeenCalledTimes(1);
    expect(
      tx.customer.update.mock.calls[0][0].data.balance.decrement.toString(),
    ).toBe('100');
  });

  it('allows a payment against an invoice that is not yet fully paid (routed via FIFO)', async () => {
    const { sut, tx } = makeSut();
    const unpaidInvoice = {
      id: 'inv1',
      totalAmount: new Prisma.Decimal(200),
      paidAt: null,
      payments: [],
    };
    tx.invoice.findMany.mockResolvedValue([unpaidInvoice]);

    await sut.record('s1', {
      customerId: 'c1',
      amount: 100,
    });

    expect(tx.payment.create).toHaveBeenCalledTimes(1);
    expect(tx.payment.create.mock.calls[0][0].data.invoiceId).toBe('inv1');
  });

  it('allows a CASH payment without a transactionId', async () => {
    const { sut, tx } = makeSut();

    await sut.record('s1', { customerId: 'c1', amount: 100 });

    expect(tx.payment.create).toHaveBeenCalledTimes(1);
  });

  it('decrements customer balance by the exact amount paid (FIFO payment)', async () => {
    const { sut, tx } = makeSut();

    await sut.record('s1', {
      customerId: 'c1',
      amount: 250.5,
    });

    const arg = tx.customer.update.mock.calls[0][0];
    expect(arg.where).toEqual({ id: 'c1' });
    expect(arg.data.balance.decrement.toString()).toBe('250.5');
  });

  it('handles over-payment on an invoice: balance is still decremented by full amount (goes negative as credit)', async () => {
    const { sut, tx } = makeSut();

    await sut.record('s1', {
      customerId: 'c1',
      amount: 500,
      method: PaymentMethod.BANK_TRANSFER,
      transactionId: 'NEFT-12345',
    });

    expect(tx.customer.update.mock.calls[0][0].data.balance.decrement).toEqual(
      new Prisma.Decimal(500),
    );
  });

  it('decrements the customer balance even for a payment with no invoiceId (routed via FIFO)', async () => {
    const { sut, tx } = makeSut();

    await sut.record('s1', { customerId: 'c1', amount: 250.5 });

    expect(tx.payment.create).toHaveBeenCalledTimes(1);
    expect(tx.customer.update).toHaveBeenCalledTimes(1);
    expect(
      tx.customer.update.mock.calls[0][0].data.balance.decrement.toString(),
    ).toBe('250.5');
  });

  it('writes the payment and the invoice balance update through the same transaction', async () => {
    const { sut, tx } = makeSut();

    await sut.record('s1', { customerId: 'c1', amount: 10 });

    expect(tx.payment.create).toHaveBeenCalledTimes(1);
    expect(tx.customer.update).toHaveBeenCalledTimes(1);
  });

  it('distributes a payment across multiple unpaid invoices in FIFO order', async () => {
    const { sut, tx } = makeSut();

    const unpaidInvoices = [
      {
        id: 'inv-jan',
        month: '2026-01',
        totalAmount: new Prisma.Decimal(100),
        paidAt: null,
        jarsReturned: 0,
        payments: [],
      },
      {
        id: 'inv-feb',
        month: '2026-02',
        totalAmount: new Prisma.Decimal(50),
        paidAt: null,
        jarsReturned: 0,
        payments: [],
      },
    ];

    tx.invoice.findMany.mockResolvedValue(unpaidInvoices);

    // Customer pays $120
    await sut.record('s1', { customerId: 'c1', amount: 120 });

    // Two payments should be created (100 for Jan, 20 for Feb)
    expect(tx.payment.create).toHaveBeenCalledTimes(2);
    expect(tx.payment.create.mock.calls[0][0].data).toEqual(
      expect.objectContaining({
        invoiceId: 'inv-jan',
        amount: new Prisma.Decimal(100),
      }),
    );
    expect(tx.payment.create.mock.calls[1][0].data).toEqual(
      expect.objectContaining({
        invoiceId: 'inv-feb',
        amount: new Prisma.Decimal(20),
      }),
    );

    // Jan is marked as paid, Feb is not
    expect(tx.invoice.update).toHaveBeenCalledTimes(1);
    expect(tx.invoice.update.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        where: { id: 'inv-jan' },
        data: { paidAt: expect.any(Date) },
      }),
    );

    // Customer balance is decremented by 120
    expect(tx.customer.update).toHaveBeenCalledTimes(1);
    expect(
      tx.customer.update.mock.calls[0][0].data.balance.decrement.toString(),
    ).toBe('120');
  });
});

/**
 * Full-settlement — marks invoice paidAt when fully paid.
 * (jarsReturned reconciliation removed from schema/service.)
 */
describe('PaymentService.record — full settlement', () => {
  const makeSutWithInvoice = (invoice: {
    id: string;
    customerId: string;
    totalAmount: Prisma.Decimal;
    paidAt: Date | null;
    payments: { amount: Prisma.Decimal }[];
  }) => {
    const tx = {
      payment: { create: jest.fn().mockResolvedValue({ id: 'pay1' }) },
      customer: { update: jest.fn().mockResolvedValue({}) },
      invoice: {
        findMany: jest.fn().mockResolvedValue(invoice.paidAt ? [] : [invoice]),
        findFirst: jest.fn().mockResolvedValue(invoice),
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

  it('sets paidAt on the invoice when payment fully settles it', async () => {
    const { sut, tx } = makeSutWithInvoice({
      id: 'inv1',
      customerId: 'c1',
      totalAmount: new Prisma.Decimal(1000),
      paidAt: null,
      payments: [],
    });

    await sut.record('s1', { customerId: 'c1', amount: 1000 });

    expect(tx.invoice.update).toHaveBeenCalledTimes(1);
    expect(tx.invoice.update.mock.calls[0][0].data.paidAt).toBeInstanceOf(Date);
    // balance decrement only — no jarBalance write
    expect(tx.customer.update).toHaveBeenCalledTimes(1);
    expect(tx.customer.update.mock.calls[0][0].data).not.toHaveProperty(
      'jarBalance',
    );
  });

  it('does NOT set paidAt on a partial payment', async () => {
    const { sut, tx } = makeSutWithInvoice({
      id: 'inv1',
      customerId: 'c1',
      totalAmount: new Prisma.Decimal(1000),
      paidAt: null,
      payments: [],
    });

    await sut.record('s1', { customerId: 'c1', amount: 400 });

    expect(tx.invoice.update).not.toHaveBeenCalled();
    expect(tx.customer.update).toHaveBeenCalledTimes(1);
    expect(tx.customer.update.mock.calls[0][0].data).not.toHaveProperty(
      'jarBalance',
    );
  });

  it('sets paidAt on the second payment that completes the invoice', async () => {
    const { sut, tx } = makeSutWithInvoice({
      id: 'inv1',
      customerId: 'c1',
      totalAmount: new Prisma.Decimal(1000),
      paidAt: null,
      payments: [{ amount: new Prisma.Decimal(400) }],
    });

    await sut.record('s1', { customerId: 'c1', amount: 600 });

    expect(tx.invoice.update).toHaveBeenCalledTimes(1);
    expect(tx.invoice.update.mock.calls[0][0].data.paidAt).toBeInstanceOf(Date);
  });

  it('leaves invoice untouched for a payment with no invoices at all', async () => {
    const tx = {
      payment: { create: jest.fn().mockResolvedValue({ id: 'pay1' }) },
      customer: { update: jest.fn().mockResolvedValue({}) },
      invoice: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
      },
    };
    const prisma = {
      customer: { findFirst: jest.fn().mockResolvedValue({ id: 'c1' }) },
      $transaction: jest.fn((cb: (t: typeof tx) => unknown) => cb(tx)),
    } as unknown as PrismaService;

    const sut = new PaymentService(prisma);
    await sut.record('s1', { customerId: 'c1', amount: 250 });

    expect(tx.customer.update).toHaveBeenCalledTimes(1);
    expect(tx.customer.update.mock.calls[0][0].data).not.toHaveProperty(
      'jarBalance',
    );
  });
});
