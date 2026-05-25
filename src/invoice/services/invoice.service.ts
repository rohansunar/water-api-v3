import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PaymentType, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/services/prisma.service';
import { ensureEmptyJarProduct } from '../../product/jar-product.util';
import { GenerateInvoiceDto } from '../dto/generate-invoice.dto';
import { ListInvoiceQueryDto } from '../dto/list-invoice.dto';

@Injectable()
export class InvoiceService {
  constructor(private readonly prisma: PrismaService) {}

  async list(sellerId: string, q: ListInvoiceQueryDto) {
    const where: Prisma.InvoiceWhereInput = { sellerId };
    if (q.customerId) where.customerId = q.customerId;
    if (q.month) where.month = q.month;
    if (q.from) where.periodTo = { gte: dayStart(q.from) };
    if (q.to) where.periodFrom = { lte: dayStart(q.to) };
    return this.prisma.invoice.findMany({
      where,
      orderBy: [{ month: 'desc' }, { createdAt: 'desc' }],
      // customerCode included so invoice list/PDF/WhatsApp templates can
      // show the seller's Excel-style ID without re-fetching Customer.
      include: {
        customer: {
          select: { id: true, customerCode: true, name: true, phone: true },
        },
      },
      take: 500,
    });
  }

  async getOne(sellerId: string, id: string) {
    const invoice = await this.prisma.invoice.findFirst({
      where: { id, sellerId },
      include: {
        customer: true,
        payments: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!invoice) throw new NotFoundException('Invoice not found');
    return this.enrichWithLineItems(sellerId, invoice);
  }

  /**
   * Lists a customer's invoices for the most recent 12 months
   * (current month inclusive), newest first.
   *
   * Unlike `getOne`, this is a lightweight list view: it does NOT
   * enrich invoices with `lineItems`, and the related customer is
   * trimmed down to just its `name`.
   */
  async getForCustomer(sellerId: string, customerId: string) {
    // Reject early if the customer isn't owned by this seller.
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, sellerId },
      select: { id: true },
    });
    if (!customer) throw new NotFoundException('Customer not found');

    // `month` is a `YYYY-MM` string whose lexicographic order matches
    // its chronological order, so a single `gte` lower bound is enough
    // to capture the trailing 12-month window.
    const fromMonth = monthsAgo(11);

    return this.prisma.invoice.findMany({
      where: { sellerId, customerId, month: { gte: fromMonth } },
      orderBy: { month: 'desc' },
      include: {
        // customerCode kept alongside name for header/title rendering.
        customer: { select: { customerCode: true, name: true } },
        payments: { orderBy: { createdAt: 'desc' } },
      },
    });
  }

  private async enrichWithLineItems<
    T extends {
      customerId: string;
      month: string;
      totalAmount: Prisma.Decimal;
      payments: { amount: Prisma.Decimal }[];
    },
  >(sellerId: string, invoice: T) {
    const { from, endExclusive } = monthRange(invoice.month);
    const [deliveries, sales] = await Promise.all([
      this.prisma.delivery.findMany({
        where: {
          sellerId,
          customerId: invoice.customerId,
          deliveryDate: { gte: from, lt: endExclusive },
        },
        orderBy: { deliveryDate: 'asc' },
      }),
      this.prisma.sale.findMany({
        where: {
          sellerId,
          customerId: invoice.customerId,
          paymentType: PaymentType.BILL,
          date: { gte: from, lt: endExclusive },
        },
        orderBy: { date: 'asc' },
        include: { product: { select: { id: true, name: true } } },
      }),
    ]);

    const paid = invoice.payments.reduce(
      (s, p) => s.plus(p.amount),
      new Prisma.Decimal(0),
    );
    const outstanding = invoice.totalAmount.minus(paid);

    return {
      ...invoice,
      lineItems: { deliveries, sales },
      paidTotal: paid.toFixed(2),
      outstanding: outstanding.toFixed(2),
    };
  }

  async generate(sellerId: string, dto: GenerateInvoiceDto) {
    const month = dto.month ?? currentMonth();
    const range = monthRange(month);

    const customers = dto.customerId
      ? await this.prisma.customer.findMany({
          where: { id: dto.customerId, sellerId },
        })
      : await this.prisma.customer.findMany({
          where: { sellerId, isActive: true },
        });

    if (dto.customerId && customers.length === 0) {
      throw new NotFoundException('Customer not found');
    }

    const built = await Promise.all(
      customers.map((c) => this.buildAndUpsert(sellerId, c.id, month, range)),
    );
    const invoices = built.filter(
      (i): i is NonNullable<typeof i> => i !== null,
    );
    const skipped = built.length - invoices.length;
    return { month, count: invoices.length, skipped, invoices };
  }

  async generateForCustomer(
    sellerId: string,
    customerId: string,
    month?: string,
  ) {
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, sellerId },
    });
    if (!customer) throw new NotFoundException('Customer not found');

    const targetMonth = month ?? currentMonth();
    const invoice = await this.buildAndUpsert(
      sellerId,
      customerId,
      targetMonth,
      monthRange(targetMonth),
    );
    return {
      month: targetMonth,
      generated: invoice !== null,
      invoice,
    };
  }

  /**
   * Builds (or refreshes) the monthly invoice for one customer and re-syncs
   * `Customer.balance` in the same transaction.
   *
   * Phase 4 — jar-balance breakdown:
   *  - `waterDeliveryTotal` = sum(quantity * unitPrice) — the customer's
   *    consumption charge. Always uses the per-delivery `unitPrice` snapshot
   *    (which itself derives from `Customer.pricePerJar` at delivery time).
   *  - `jarsDeliveryTotal` and `jarsOnHoldTotal` are INFORMATIONAL line items
   *    priced at the seller's `isJarProduct` Product price so both jar rows
   *    speak the same currency unit. Only `jarsOnHoldTotal` is added into
   *    `totalAmount` — `jarsDeliveryTotal` shows the gross-jar value out the
   *    door but isn't billed (jars come back as `emptyReturned`).
   *  - `jarsReturned` is frozen here so a later delivery edit cannot move the
   *    payment-time `Customer.jarBalance` adjustment that PaymentService
   *    applies on full settlement (see Phase 5).
   *  - `Customer.jarBalance` is NEVER mutated here. It is owned exclusively by
   *    the delivery write paths (Phase 2/3) and PaymentService (Phase 5).
   */
  private async buildAndUpsert(
    sellerId: string,
    customerId: string,
    month: string,
    range: { from: Date; periodTo: Date; endExclusive: Date },
  ) {
    const { from, periodTo, endExclusive } = range;
    const [deliveries, sales, prevUnpaid, customer, jarProductInitial] =
      await Promise.all([
        this.prisma.delivery.findMany({
          where: {
            sellerId,
            customerId,
            deliveryDate: { gte: from, lt: endExclusive },
          },
        }),
        this.prisma.sale.findMany({
          where: {
            sellerId,
            customerId,
            paymentType: PaymentType.BILL,
            date: { gte: from, lt: endExclusive },
          },
        }),
        this.prisma.invoice.findMany({
          where: { sellerId, customerId, month: { lt: month }, paidAt: null },
          include: { payments: true },
        }),
        this.prisma.customer.findUnique({
          where: { id: customerId },
          select: { jarBalance: true },
        }),
        this.prisma.product.findFirst({
          where: { sellerId, isJarProduct: true },
          select: { price: true },
        }),
      ]);

    // Phase 0 backfill + seller signup guarantee one `isJarProduct` per
    // seller; the lazy create here is a safety net so an invoice generation
    // can never NPE on a partially-initialised seller.
    const jarProduct = jarProductInitial ?? (await this.ensureJarPrice(sellerId));
    const jarPrice = jarProduct.price;

    const jarBalance = customer?.jarBalance ?? 0;

    const jarsDeliveryQuantity = deliveries.reduce((s, d) => s + d.quantity, 0);
    const jarsDeliveryTotal = jarPrice.mul(jarsDeliveryQuantity);
    const jarsReturned = deliveries.reduce((s, d) => s + d.emptyReturned, 0);

    // Negative `jarBalance` means the customer returned more than they took
    // (a credit owed to them); we don't bill anything in that case.
    const jarsOnHoldQuantity = jarBalance > 0 ? jarBalance : 0;
    const jarsOnHoldTotal = jarPrice.mul(jarsOnHoldQuantity);

    const waterDeliveryTotal = deliveries.reduce(
      (s, d) => s.plus(d.unitPrice.mul(d.quantity)),
      new Prisma.Decimal(0),
    );
    const productsTotal = sales.reduce(
      (s, p) => s.plus(p.totalAmount),
      new Prisma.Decimal(0),
    );
    const previousBalance = prevUnpaid.reduce((s, inv) => {
      const paid = inv.payments.reduce(
        (p, x) => p.plus(x.amount),
        new Prisma.Decimal(0),
      );
      return s.plus(inv.totalAmount.minus(paid));
    }, new Prisma.Decimal(0));

    const totalAmount = waterDeliveryTotal
      .plus(productsTotal)
      .plus(jarsOnHoldTotal)
      .plus(previousBalance);

    // Nothing billable and no carryover → no invoice. The customer's
    // balance is left untouched (it is already whatever the existing
    // invoices dictate; there is no new financial event to reflect).
    // We now ALSO bill jars-on-hold even when there were zero deliveries
    // (e.g. customer skipped the month but still holds N jars).
    if (
      deliveries.length === 0 &&
      sales.length === 0 &&
      previousBalance.isZero() &&
      jarsOnHoldQuantity === 0
    ) {
      return null;
    }

    // Phase 7 dropped the legacy `jarsQuantity` / `jarsTotal` columns.
    // `jarsDeliveryQuantity` is the renamed jarsQuantity; the old
    // `jarsTotal` (= water-delivery revenue) is no longer persisted —
    // `totalAmount − productsTotal − jarsOnHoldTotal − previousBalance`
    // reconstructs it if needed, but no consumer requires it post-cutover.
    const invoiceData = {
      periodFrom: from,
      periodTo,
      jarsDeliveryQuantity,
      jarsDeliveryTotal,
      jarsOnHoldQuantity,
      jarsOnHoldTotal,
      jarsReturned,
      productsTotal,
      previousBalance,
      totalAmount,
    };

    // Upsert the invoice and re-sync the customer's running balance in
    // one transaction so the invoice and `Customer.balance` can never
    // disagree if a write fails midway.
    return this.prisma.$transaction(async (tx) => {
      const invoice = await tx.invoice.upsert({
        where: { customerId_month: { customerId, month } },
        create: {
          sellerId,
          customerId,
          month,
          ...invoiceData,
        },
        update: invoiceData,
        include: {
          // customerCode returned so the generate response carries the
          // ID a seller would reconcile against their Excel sheet.
          customer: {
            select: { id: true, customerCode: true, name: true, phone: true },
          },
        },
      });

      await this.syncCustomerBalance(tx, customerId);
      return invoice;
    });
  }

  /**
   * Lazy fallback: if a seller is missing their "Empty Jar" product (should
   * never happen post-Phase-0 + signup hook, but we are defence-in-depth here)
   * we create it on the fly and re-read its price so invoice generation never
   * blows up on a half-provisioned seller.
   */
  private async ensureJarPrice(sellerId: string): Promise<{ price: Prisma.Decimal }> {
    await ensureEmptyJarProduct(this.prisma, sellerId);
    const refetched = await this.prisma.product.findFirst({
      where: { sellerId, isJarProduct: true },
      select: { price: true },
    });
    if (!refetched) {
      // ensureEmptyJarProduct just created it; absence here means a concurrent
      // delete or a Prisma client desync — both are server-misconfiguration
      // class errors, not user input errors.
      throw new Error(
        `Jar product missing for seller ${sellerId} after ensure attempt`,
      );
    }
    return refetched;
  }

  /**
   * Recomputes `Customer.balance` from the customer's most recent
   * invoice and writes it back.
   *
   * WHY only the latest invoice: `buildAndUpsert` rolls every unpaid
   * earlier invoice into the newest invoice's `previousBalance` (and
   * therefore its `totalAmount`). So the newest invoice's *outstanding*
   * (`totalAmount − payments applied to it`) already IS the customer's
   * full running balance — summing across invoices would double-count
   * the carried-forward amounts.
   *
   * A negative result is intentional and kept: it represents an advance
   * / credit the customer can spend on future invoices, matching how
   * over-payments behave in `PaymentService.record`.
   */
  private async syncCustomerBalance(
    tx: Prisma.TransactionClient,
    customerId: string,
  ) {
    const latest = await tx.invoice.findFirst({
      where: { customerId },
      orderBy: { month: 'desc' },
      include: { payments: { select: { amount: true } } },
    });

    const balance = latest
      ? latest.payments.reduce(
          (bal, p) => bal.minus(p.amount),
          latest.totalAmount,
        )
      : new Prisma.Decimal(0);

    await tx.customer.update({
      where: { id: customerId },
      data: { balance },
    });
  }
}

function currentMonth(): string {
  return monthsAgo(0);
}

// `n` months before the current UTC month, as `YYYY-MM`.
// Anchored to day 1 so day-of-month overflow (e.g. Mar 31 → Feb) can't
// shift the resulting month.
function monthsAgo(n: number): string {
  const now = new Date();
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function monthRange(month: string): {
  from: Date;
  periodTo: Date;
  endExclusive: Date;
} {
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  if (!m) throw new BadRequestException(`Invalid month: ${month}`);
  const year = Number(m[1]);
  const monthIdx = Number(m[2]) - 1;
  const from = new Date(Date.UTC(year, monthIdx, 1));
  const periodTo = new Date(Date.UTC(year, monthIdx + 1, 0));
  const endExclusive = new Date(Date.UTC(year, monthIdx + 1, 1));
  return { from, periodTo, endExclusive };
}

function dayStart(value: string): Date {
  const d = new Date(value);
  if (Number.isNaN(d.getTime()))
    throw new BadRequestException(`Invalid date: ${value}`);
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
  );
}
