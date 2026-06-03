import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PaymentMethod, Prisma } from '@prisma/client';
import { PaymentService } from 'src/payment/services/payment.service';
import type { PrismaService } from 'src/prisma/services/prisma.service';

/**
 * Focus of these tests:
 *  1. digital methods must carry a `transactionId`
 *  2. invoiceId is mandatory for payments
 *  3. invoice is marked paidAt when fully settled
 *  4. Payment adjusts customer balance correctly (handles positive/negative)
 */
describe('PaymentService.record', () => {
  const makeSut = () => {
    const tx = {
      payment: {
        create: jest.fn().mockResolvedValue({ id: 'pay1' }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      customer: {
        update: jest.fn().mockResolvedValue({}),
        findFirst: jest
          .fn()
          .mockResolvedValue({ id: 'c1', balance: new Prisma.Decimal(0) }),
      },
      invoice: {
        update: jest.fn().mockResolvedValue({}),
      },
    };
    const prisma = {
      customer: {
        findFirst: jest
          .fn()
          .mockResolvedValue({ id: 'c1', balance: new Prisma.Decimal(0) }),
      },
      invoice: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'inv1',
          totalAmount: new Prisma.Decimal(1000),
        }),
      },
      payment: { findMany: jest.fn().mockResolvedValue([]) },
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
        invoiceId: 'inv1',
        method: PaymentMethod.UPI,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('creates payment against the specified invoiceId', async () => {
    const { sut, tx } = makeSut();

    await sut.record('s1', {
      customerId: 'c1',
      amount: 100,
      invoiceId: 'inv1',
    });

    expect(tx.payment.create).toHaveBeenCalledTimes(1);
    expect(tx.payment.create.mock.calls[0][0].data.invoiceId).toBe('inv1');
    expect(tx.payment.create.mock.calls[0][0].data.amount.toString()).toBe(
      '100',
    );
  });

  it('sets paidAt on the invoice when payment fully settles it', async () => {
    const { sut, tx } = makeSut();

    await sut.record('s1', {
      customerId: 'c1',
      amount: 1000,
      invoiceId: 'inv1',
    });

    expect(tx.invoice.update).toHaveBeenCalledTimes(1);
    expect(tx.invoice.update.mock.calls[0][0].data.paidAt).toBeInstanceOf(Date);
  });

  it('does NOT set paidAt on a partial payment', async () => {
    const { sut, tx, prisma } = makeSut();
    (prisma.invoice.findFirst as jest.Mock).mockResolvedValueOnce({
      id: 'inv1',
      totalAmount: new Prisma.Decimal(1000),
    });

    await sut.record('s1', {
      customerId: 'c1',
      amount: 400,
      invoiceId: 'inv1',
    });

    expect(tx.invoice.update).not.toHaveBeenCalled();
  });

  it('sets paidAt on a subsequent payment that completes the invoice', async () => {
    const { sut, tx, prisma } = makeSut();
    (prisma.invoice.findFirst as jest.Mock).mockResolvedValueOnce({
      id: 'inv1',
      totalAmount: new Prisma.Decimal(1000),
    });
    (prisma.payment.findMany as jest.Mock).mockResolvedValue([
      { amount: new Prisma.Decimal(400) },
    ]);

    await sut.record('s1', {
      customerId: 'c1',
      amount: 600,
      invoiceId: 'inv1',
    });

    expect(tx.invoice.update).toHaveBeenCalledTimes(1);
    expect(tx.invoice.update.mock.calls[0][0].data.paidAt).toBeInstanceOf(Date);
  });

  it('rejects payment for already fully paid invoice', async () => {
    const { sut, prisma } = makeSut();
    (prisma.invoice.findFirst as jest.Mock).mockResolvedValueOnce({
      id: 'inv1',
      totalAmount: new Prisma.Decimal(400),
    });
    (prisma.payment.findMany as jest.Mock).mockResolvedValue([
      { amount: new Prisma.Decimal(400) },
    ]);

    await expect(
      sut.record('s1', {
        customerId: 'c1',
        amount: 100,
        invoiceId: 'inv1',
      }),
    ).rejects.toThrow('Invoice is already fully paid');
  });

  it('rejects payment for overpaid invoice', async () => {
    const { sut, prisma } = makeSut();
    (prisma.invoice.findFirst as jest.Mock).mockResolvedValueOnce({
      id: 'inv1',
      totalAmount: new Prisma.Decimal(400),
    });
    (prisma.payment.findMany as jest.Mock).mockResolvedValue([
      { amount: new Prisma.Decimal(500) },
    ]);

    await expect(
      sut.record('s1', {
        customerId: 'c1',
        amount: 100,
        invoiceId: 'inv1',
      }),
    ).rejects.toThrow('Invoice is already fully paid (overpaid)');
  });

  it('adjusts customer balance correctly when starting at zero', async () => {
    const { sut, tx } = makeSut();

    await sut.record('s1', {
      customerId: 'c1',
      amount: 250.5,
      invoiceId: 'inv1',
    });

    const updatedBalance = tx.customer.update.mock.calls[0][0].data.balance;
    expect(updatedBalance.toString()).toBe('-250.5');
  });

  it('rejects invoiceId that does not belong to customer', async () => {
    const { sut, prisma } = makeSut();
    (prisma.invoice.findFirst as jest.Mock).mockResolvedValueOnce(null);

    await expect(
      sut.record('s1', {
        customerId: 'c1',
        amount: 100,
        invoiceId: 'wrong-inv',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects customerId that does not belong to seller', async () => {
    const { sut, prisma } = makeSut();
    (prisma.customer.findFirst as jest.Mock).mockResolvedValueOnce(null);

    await expect(
      sut.record('s1', {
        customerId: 'wrong-c',
        amount: 100,
        invoiceId: 'inv1',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('allows a CASH payment without a transactionId', async () => {
    const { sut, tx } = makeSut();

    await sut.record('s1', {
      customerId: 'c1',
      amount: 100,
      invoiceId: 'inv1',
    });

    expect(tx.payment.create).toHaveBeenCalledTimes(1);
  });

  it('Scenario 1: balance -370, payment 370, result should be 0', async () => {
    const { sut, tx, prisma } = makeSut();
    (prisma.customer.findFirst as jest.Mock).mockResolvedValueOnce({
      id: 'c1',
      balance: new Prisma.Decimal(-370),
    });
    (prisma.payment.findMany as jest.Mock).mockResolvedValue([]);

    await sut.record('s1', {
      customerId: 'c1',
      amount: 370,
      invoiceId: 'inv1',
    });

    const updatedBalance = tx.customer.update.mock.calls[0][0].data.balance;
    expect(updatedBalance.toString()).toBe('0');
  });

  it('Scenario 2: balance 370, payment 370, result should be 0', async () => {
    const { sut, tx, prisma } = makeSut();
    (prisma.customer.findFirst as jest.Mock).mockResolvedValueOnce({
      id: 'c1',
      balance: new Prisma.Decimal(370),
    });
    (prisma.payment.findMany as jest.Mock).mockResolvedValue([]);

    await sut.record('s1', {
      customerId: 'c1',
      amount: 370,
      invoiceId: 'inv1',
    });

    const updatedBalance = tx.customer.update.mock.calls[0][0].data.balance;
    expect(updatedBalance.toString()).toBe('0');
  });

  it('Scenario 3: balance -370, payment 170, result should be -200', async () => {
    const { sut, tx, prisma } = makeSut();
    (prisma.customer.findFirst as jest.Mock).mockResolvedValueOnce({
      id: 'c1',
      balance: new Prisma.Decimal(-370),
    });
    (prisma.payment.findMany as jest.Mock).mockResolvedValue([]);

    await sut.record('s1', {
      customerId: 'c1',
      amount: 170,
      invoiceId: 'inv1',
    });

    const updatedBalance = tx.customer.update.mock.calls[0][0].data.balance;
    expect(updatedBalance.toString()).toBe('-200');
  });

  it('Scenario 4: balance 370, payment 170, result should be 200', async () => {
    const { sut, tx, prisma } = makeSut();
    (prisma.customer.findFirst as jest.Mock).mockResolvedValueOnce({
      id: 'c1',
      balance: new Prisma.Decimal(370),
    });
    (prisma.payment.findMany as jest.Mock).mockResolvedValue([]);

    await sut.record('s1', {
      customerId: 'c1',
      amount: 170,
      invoiceId: 'inv1',
    });

    const updatedBalance = tx.customer.update.mock.calls[0][0].data.balance;
    expect(updatedBalance.toString()).toBe('200');
  });

  it('Scenario 5: credit invoice total -500, payment 500, settles and sets paidAt', async () => {
    const { sut, tx, prisma } = makeSut();
    (prisma.customer.findFirst as jest.Mock).mockResolvedValueOnce({
      id: 'c1',
      balance: new Prisma.Decimal(-500),
    });
    (prisma.invoice.findFirst as jest.Mock).mockResolvedValueOnce({
      id: 'inv1',
      totalAmount: new Prisma.Decimal(-500),
    });
    (prisma.payment.findMany as jest.Mock).mockResolvedValue([]);

    await sut.record('s1', {
      customerId: 'c1',
      amount: 500,
      invoiceId: 'inv1',
    });

    const updatedBalance = tx.customer.update.mock.calls[0][0].data.balance;
    expect(updatedBalance.toString()).toBe('0');
    expect(tx.invoice.update).toHaveBeenCalledTimes(1);
    expect(tx.invoice.update.mock.calls[0][0].data.paidAt).toBeInstanceOf(Date);
  });

  it('Scenario 6: credit invoice total -500, payment 300, reduces credit but does not settle', async () => {
    const { sut, tx, prisma } = makeSut();
    (prisma.customer.findFirst as jest.Mock).mockResolvedValueOnce({
      id: 'c1',
      balance: new Prisma.Decimal(-500),
    });
    (prisma.invoice.findFirst as jest.Mock).mockResolvedValueOnce({
      id: 'inv1',
      totalAmount: new Prisma.Decimal(-500),
    });
    (prisma.payment.findMany as jest.Mock).mockResolvedValue([]);

    await sut.record('s1', {
      customerId: 'c1',
      amount: 300,
      invoiceId: 'inv1',
    });

    const updatedBalance = tx.customer.update.mock.calls[0][0].data.balance;
    expect(updatedBalance.toString()).toBe('-200');
    expect(tx.invoice.update).not.toHaveBeenCalled();
  });

  it('Scenario 7: credit invoice already fully settled, rejects further payment', async () => {
    const { sut, prisma } = makeSut();
    (prisma.customer.findFirst as jest.Mock).mockResolvedValueOnce({
      id: 'c1',
      balance: new Prisma.Decimal(0),
    });
    (prisma.invoice.findFirst as jest.Mock).mockResolvedValueOnce({
      id: 'inv1',
      totalAmount: new Prisma.Decimal(-500),
    });
    (prisma.payment.findMany as jest.Mock).mockResolvedValue([
      { amount: new Prisma.Decimal(500) },
    ]);

    await expect(
      sut.record('s1', {
        customerId: 'c1',
        amount: 100,
        invoiceId: 'inv1',
      }),
    ).rejects.toThrow('Invoice credit already fully settled');
  });

  it('Scenario 8: credit invoice overpaid, rejects payment', async () => {
    const { sut, prisma } = makeSut();
    (prisma.customer.findFirst as jest.Mock).mockResolvedValueOnce({
      id: 'c1',
      balance: new Prisma.Decimal(100),
    });
    (prisma.invoice.findFirst as jest.Mock).mockResolvedValueOnce({
      id: 'inv1',
      totalAmount: new Prisma.Decimal(-500),
    });
    (prisma.payment.findMany as jest.Mock).mockResolvedValue([
      { amount: new Prisma.Decimal(600) },
    ]);

    await expect(
      sut.record('s1', {
        customerId: 'c1',
        amount: 100,
        invoiceId: 'inv1',
      }),
    ).rejects.toThrow('Invoice credit already fully settled (overpaid)');
  });
});
