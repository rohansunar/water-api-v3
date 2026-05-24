import { Prisma } from '@prisma/client';
import { InvoiceService } from './invoice.service';
import type { PrismaService } from '../../prisma/services/prisma.service';

/**
 * Test helper — builds a mocked PrismaService for `generateForCustomer` flows.
 *
 * WHY a single shared helper: every test variant only needs to override
 * deliveries / sales / prev-unpaid / customer.jarBalance / jar-product price
 * and the latest-invoice snapshot that `syncCustomerBalance` will read.
 * Keeping the wiring in one place stops each test re-declaring the entire
 * mock surface (deliveries, sales, invoice.findMany, $transaction, etc.).
 */
type LatestInvoice = {
  totalAmount: Prisma.Decimal;
  payments: { amount: Prisma.Decimal }[];
} | null;

type Overrides = {
  deliveries?: Array<{
    quantity: number;
    emptyReturned: number;
    unitPrice: Prisma.Decimal;
  }>;
  sales?: Array<{ totalAmount: Prisma.Decimal }>;
  prevUnpaid?: Array<{
    totalAmount: Prisma.Decimal;
    payments: { amount: Prisma.Decimal }[];
  }>;
  jarBalance?: number;
  jarProductPrice?: Prisma.Decimal | null;
  latestInvoice?: LatestInvoice;
};

function makeSut(overrides: Overrides = {}) {
  const {
    deliveries = [],
    sales = [],
    prevUnpaid = [],
    jarBalance = 0,
    jarProductPrice = new Prisma.Decimal(200),
    latestInvoice = null,
  } = overrides;

  const tx = {
    invoice: {
      upsert: jest.fn().mockResolvedValue({ id: 'inv-new' }),
      findFirst: jest.fn().mockResolvedValue(latestInvoice),
    },
    customer: { update: jest.fn().mockResolvedValue({}) },
  };

  const prismaProductFindFirst = jest
    .fn()
    .mockResolvedValue(
      jarProductPrice == null ? null : { price: jarProductPrice },
    );
  const prismaProductCreate = jest.fn().mockResolvedValue({ id: 'jar-prod-1' });

  const prisma = {
    customer: {
      findFirst: jest.fn().mockResolvedValue({ id: 'c1' }),
      findUnique: jest.fn().mockResolvedValue({ jarBalance }),
    },
    delivery: { findMany: jest.fn().mockResolvedValue(deliveries) },
    sale: { findMany: jest.fn().mockResolvedValue(sales) },
    invoice: { findMany: jest.fn().mockResolvedValue(prevUnpaid) },
    product: {
      findFirst: prismaProductFindFirst,
      create: prismaProductCreate,
    },
    $transaction: jest.fn((cb: (t: typeof tx) => unknown) => cb(tx)),
  } as unknown as PrismaService;

  return { sut: new InvoiceService(prisma), tx, prismaProductFindFirst };
}

/**
 * Focus: generating an invoice must re-sync `Customer.balance` to the
 * customer's LATEST invoice outstanding (`totalAmount − payments`),
 * transactionally with the upsert.
 *
 * These tests pre-date Phase 4; they assert the balance-sync invariant and
 * must keep passing across the breakdown refactor.
 */
describe('InvoiceService.generateForCustomer balance sync', () => {
  it("sets customer balance to the latest invoice's outstanding (total − payments)", async () => {
    const { sut, tx } = makeSut({
      deliveries: [{ quantity: 10, emptyReturned: 0, unitPrice: new Prisma.Decimal(30) }],
      latestInvoice: {
        totalAmount: new Prisma.Decimal(1000),
        payments: [
          { amount: new Prisma.Decimal(300) },
          { amount: new Prisma.Decimal(200) },
        ],
      },
    });

    await sut.generateForCustomer('s1', 'c1', '2026-05');

    const arg = tx.customer.update.mock.calls[0][0];
    expect(arg.where).toEqual({ id: 'c1' });
    expect(arg.data.balance.toString()).toBe('500'); // 1000 - 300 - 200
  });

  it('keeps balance negative when the customer has overpaid (credit carried forward)', async () => {
    const { sut, tx } = makeSut({
      deliveries: [{ quantity: 10, emptyReturned: 0, unitPrice: new Prisma.Decimal(30) }],
      latestInvoice: {
        totalAmount: new Prisma.Decimal(100),
        payments: [{ amount: new Prisma.Decimal(450) }],
      },
    });

    await sut.generateForCustomer('s1', 'c1', '2026-05');

    expect(tx.customer.update.mock.calls[0][0].data.balance.toString()).toBe(
      '-350',
    );
  });

  it('runs the upsert and the balance update in one transaction', async () => {
    const { sut, tx } = makeSut({
      deliveries: [{ quantity: 10, emptyReturned: 0, unitPrice: new Prisma.Decimal(30) }],
      latestInvoice: {
        totalAmount: new Prisma.Decimal(300),
        payments: [],
      },
    });

    await sut.generateForCustomer('s1', 'c1', '2026-05');

    expect(tx.invoice.upsert).toHaveBeenCalledTimes(1);
    expect(tx.customer.update).toHaveBeenCalledTimes(1);
  });
});

/**
 * Focus: Phase 4 breakdown — `Invoice.jarsDelivery*` / `jarsOnHold*` /
 * `jarsReturned` are populated correctly, and `totalAmount` uses the new
 * formula (waterDeliveryTotal + productsTotal + jarsOnHoldTotal +
 * previousBalance).
 *
 * Phase 7 dropped the legacy `jarsQuantity` / `jarsTotal` columns; the
 * dual-write that used to live in `buildAndUpsert` is gone.
 *
 * See docs/jar-balance-implementation-phases.plan.md §Phase 4 and §Phase 7.
 */
describe('InvoiceService.generateForCustomer Phase 4 jar billing', () => {
  it('writes the jar breakdown fields', async () => {
    const { sut, tx } = makeSut({
      deliveries: [
        { quantity: 3, emptyReturned: 2, unitPrice: new Prisma.Decimal(30) },
        { quantity: 4, emptyReturned: 4, unitPrice: new Prisma.Decimal(30) },
      ],
      jarBalance: 5,
      jarProductPrice: new Prisma.Decimal(200),
    });

    await sut.generateForCustomer('s1', 'c1', '2026-05');

    const created = tx.invoice.upsert.mock.calls[0][0].create;
    // jarsDeliveryQuantity = 3 + 4
    expect(created.jarsDeliveryQuantity).toBe(7);
    // jarsDeliveryTotal = 200 * 7
    expect(created.jarsDeliveryTotal.toString()).toBe('1400');
    // jarsReturned = 2 + 4
    expect(created.jarsReturned).toBe(6);
    // jarsOnHoldQuantity = max(0, jarBalance) = 5
    expect(created.jarsOnHoldQuantity).toBe(5);
    // jarsOnHoldTotal = 200 * 5
    expect(created.jarsOnHoldTotal.toString()).toBe('1000');

    // Phase 7 removed the legacy `jarsQuantity` / `jarsTotal` keys from
    // the upsert payload entirely (not just zero-valued).
    expect(created).not.toHaveProperty('jarsQuantity');
    expect(created).not.toHaveProperty('jarsTotal');
  });

  it('totalAmount = waterDeliveryTotal + productsTotal + jarsOnHoldTotal + previousBalance', async () => {
    const { sut, tx } = makeSut({
      deliveries: [
        { quantity: 10, emptyReturned: 8, unitPrice: new Prisma.Decimal(30) }, // water = 300
      ],
      sales: [{ totalAmount: new Prisma.Decimal(150) }], // products = 150
      prevUnpaid: [
        {
          totalAmount: new Prisma.Decimal(500),
          payments: [{ amount: new Prisma.Decimal(200) }], // carries 300
        },
      ],
      jarBalance: 2, // jarsOnHoldTotal = 200 * 2 = 400
      jarProductPrice: new Prisma.Decimal(200),
    });

    await sut.generateForCustomer('s1', 'c1', '2026-05');

    const created = tx.invoice.upsert.mock.calls[0][0].create;
    // 300 + 150 + 400 + 300 = 1150
    expect(created.totalAmount.toString()).toBe('1150');
  });

  it('skips jars-on-hold charge when jarBalance is negative (customer holds a jar credit)', async () => {
    const { sut, tx } = makeSut({
      deliveries: [
        { quantity: 2, emptyReturned: 5, unitPrice: new Prisma.Decimal(30) }, // returned > delivered
      ],
      jarBalance: -3,
      jarProductPrice: new Prisma.Decimal(200),
    });

    await sut.generateForCustomer('s1', 'c1', '2026-05');

    const created = tx.invoice.upsert.mock.calls[0][0].create;
    expect(created.jarsOnHoldQuantity).toBe(0);
    expect(created.jarsOnHoldTotal.toString()).toBe('0');
    // jarsReturned still frozen at the actual sum (= 5).
    expect(created.jarsReturned).toBe(5);
    // totalAmount = water (2*30=60) + 0 products + 0 onHold + 0 prev = 60.
    expect(created.totalAmount.toString()).toBe('60');
  });

  it('still generates an invoice when only jars-on-hold are billable (no deliveries / sales / prev)', async () => {
    // Scenario: customer skipped the month but still holds 5 jars from before.
    const { sut, tx } = makeSut({
      deliveries: [],
      sales: [],
      prevUnpaid: [],
      jarBalance: 5,
      jarProductPrice: new Prisma.Decimal(200),
    });

    const result = await sut.generateForCustomer('s1', 'c1', '2026-05');

    expect(result.generated).toBe(true);
    expect(tx.invoice.upsert).toHaveBeenCalledTimes(1);
    const created = tx.invoice.upsert.mock.calls[0][0].create;
    expect(created.jarsOnHoldQuantity).toBe(5);
    expect(created.totalAmount.toString()).toBe('1000');
  });

  it('returns null (no invoice) when nothing is billable AND jars-on-hold is zero', async () => {
    const { sut, tx } = makeSut({
      deliveries: [],
      sales: [],
      prevUnpaid: [],
      jarBalance: 0,
    });

    const result = await sut.generateForCustomer('s1', 'c1', '2026-05');

    expect(result.generated).toBe(false);
    expect(tx.invoice.upsert).not.toHaveBeenCalled();
  });

  it('does NOT mutate Customer.jarBalance during invoice generation', async () => {
    // Phase 4 contract: jarBalance is owned by delivery writes (Phase 2/3) and
    // by payments on full settlement (Phase 5) — NEVER by invoice generation.
    const { sut, tx } = makeSut({
      deliveries: [
        { quantity: 4, emptyReturned: 1, unitPrice: new Prisma.Decimal(30) },
      ],
      jarBalance: 7,
      jarProductPrice: new Prisma.Decimal(200),
    });

    await sut.generateForCustomer('s1', 'c1', '2026-05');

    // Only ONE customer.update — the balance re-sync, not a jarBalance write.
    expect(tx.customer.update).toHaveBeenCalledTimes(1);
    const updatePayload = tx.customer.update.mock.calls[0][0].data;
    expect(updatePayload).not.toHaveProperty('jarBalance');
  });

  it('lazily creates the seller jar product when missing, then re-reads its price', async () => {
    // First product.findFirst returns null → ensureEmptyJarProduct path is
    // taken → second product.findFirst returns the new price.
    const tx = {
      invoice: {
        upsert: jest.fn().mockResolvedValue({ id: 'inv-new' }),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      customer: { update: jest.fn().mockResolvedValue({}) },
    };

    // Three sequential product.findFirst calls happen on the lazy-create path:
    //   1) parallel fetch inside buildAndUpsert → missing
    //   2) ensureEmptyJarProduct's existence probe → still missing → triggers create
    //   3) ensureJarPrice's re-read after create → returns the new price
    const productFindFirst = jest
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ price: new Prisma.Decimal(200) });

    const prisma = {
      customer: {
        findFirst: jest.fn().mockResolvedValue({ id: 'c1' }),
        findUnique: jest.fn().mockResolvedValue({ jarBalance: 2 }),
      },
      delivery: { findMany: jest.fn().mockResolvedValue([]) },
      sale: { findMany: jest.fn().mockResolvedValue([]) },
      invoice: { findMany: jest.fn().mockResolvedValue([]) },
      product: {
        findFirst: productFindFirst,
        create: jest.fn().mockResolvedValue({ id: 'jar-prod-1' }),
      },
      $transaction: jest.fn((cb: (t: typeof tx) => unknown) => cb(tx)),
    } as unknown as PrismaService;

    const sut = new InvoiceService(prisma);
    await sut.generateForCustomer('s1', 'c1', '2026-05');

    expect(productFindFirst).toHaveBeenCalledTimes(3);
    expect(prisma.product.create).toHaveBeenCalledTimes(1);
    const created = tx.invoice.upsert.mock.calls[0][0].create;
    // Price was loaded from the refetch → jarsOnHoldTotal = 200 * 2 = 400.
    expect(created.jarsOnHoldTotal.toString()).toBe('400');
  });
});
