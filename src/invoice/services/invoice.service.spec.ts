import { Prisma } from '@prisma/client';
import { InvoiceService } from './invoice.service';
import type { PrismaService } from '../../prisma/services/prisma.service';

/**
 * Focus: generating an invoice must re-sync `Customer.balance` to the
 * customer's LATEST invoice outstanding (`totalAmount − payments`),
 * transactionally with the upsert.
 */
describe('InvoiceService.generateForCustomer balance sync', () => {
  const makeSut = (latestInvoice: unknown) => {
    const tx = {
      invoice: {
        upsert: jest.fn().mockResolvedValue({ id: 'inv-new' }),
        findFirst: jest.fn().mockResolvedValue(latestInvoice),
      },
      customer: { update: jest.fn().mockResolvedValue({}) },
    };
    const prisma = {
      customer: { findFirst: jest.fn().mockResolvedValue({ id: 'c1' }) },
      delivery: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            { quantity: 10, unitPrice: new Prisma.Decimal(30) },
          ]),
      },
      sale: { findMany: jest.fn().mockResolvedValue([]) },
      invoice: { findMany: jest.fn().mockResolvedValue([]) },
      $transaction: jest.fn((cb: (t: typeof tx) => unknown) => cb(tx)),
    } as unknown as PrismaService;

    return { sut: new InvoiceService(prisma), tx };
  };

  it("sets customer balance to the latest invoice's outstanding (total − payments)", async () => {
    const { sut, tx } = makeSut({
      totalAmount: new Prisma.Decimal(1000),
      payments: [
        { amount: new Prisma.Decimal(300) },
        { amount: new Prisma.Decimal(200) },
      ],
    });

    await sut.generateForCustomer('s1', 'c1', '2026-05');

    const arg = tx.customer.update.mock.calls[0][0];
    expect(arg.where).toEqual({ id: 'c1' });
    expect(arg.data.balance.toString()).toBe('500'); // 1000 - 300 - 200
  });

  it('keeps balance negative when the customer has overpaid (credit carried forward)', async () => {
    const { sut, tx } = makeSut({
      totalAmount: new Prisma.Decimal(100),
      payments: [{ amount: new Prisma.Decimal(450) }],
    });

    await sut.generateForCustomer('s1', 'c1', '2026-05');

    expect(tx.customer.update.mock.calls[0][0].data.balance.toString()).toBe(
      '-350',
    );
  });

  it('runs the upsert and the balance update in one transaction', async () => {
    const { sut, tx } = makeSut({
      totalAmount: new Prisma.Decimal(300),
      payments: [],
    });

    await sut.generateForCustomer('s1', 'c1', '2026-05');

    expect(tx.invoice.upsert).toHaveBeenCalledTimes(1);
    expect(tx.customer.update).toHaveBeenCalledTimes(1);
  });
});
