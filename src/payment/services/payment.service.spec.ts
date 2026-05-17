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
