import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PaymentType, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/services/prisma.service';
import { ensureEmptyJarProduct } from '../../product/jar-product.util';
import { ListInvoiceQueryDto } from '../dto/list-invoice.dto';
import { InvoiceStorageService } from './invoice-storage.service';
import {
  InvoicePdfService,
  InvoicePdfData,
  SellerPdfData,
} from './invoice-pdf.service';

@Injectable()
export class InvoiceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly invoiceStorage: InvoiceStorageService,
    private readonly invoicePdf: InvoicePdfService,
  ) {}

  async list(sellerId: string, q: ListInvoiceQueryDto) {
    const where: Prisma.InvoiceWhereInput = { sellerId };
    if (q.customerId) where.customerId = q.customerId;
    if (q.month) where.month = q.month;
    if (q.from) where.periodTo = { gte: dayStart(q.from) };
    if (q.to) where.periodFrom = { lte: dayStart(q.to) };
    const invoices = await this.prisma.invoice.findMany({
      where,
      orderBy: [{ month: 'desc' }, { createdAt: 'desc' }],
      include: {
        customer: {
          select: { id: true, customerCode: true, name: true, phone: true },
        },
      },
      take: 500,
    });

    return invoices.map((inv) => ({
      ...inv,
      pdfUrl: inv.invoicePdfPath ?? null,
    }));
  }

  async getForCustomer(sellerId: string, customerId: string) {
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, sellerId },
      select: { id: true },
    });
    if (!customer) throw new NotFoundException('Customer not found');

    const fromMonth = monthsAgo(11);

    return this.prisma.invoice.findMany({
      where: { sellerId, customerId, month: { gte: fromMonth } },
      orderBy: { month: 'desc' },
      include: {
        customer: { select: { customerCode: true, name: true } },
        payments: { orderBy: { createdAt: 'desc' } },
      },
    });
  }

  async generateForCustomer(
    sellerId: string,
    customerId: string,
    month?: string,
  ) {
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, sellerId },
      select: { id: true, name: true },
    });
    if (!customer) throw new NotFoundException('Customer not found');

    const targetMonth = monthsAgo(1);

    const existingInvoice = await this.prisma.invoice.findFirst({
      where: { sellerId, customerId, month: targetMonth },
    });

    if (existingInvoice) {
      throw new ConflictException(
        `Invoice for ${targetMonth} already exists for ${customer.name}.`,
      );
    }

    const invoice = await this.buildAndUpsert(
      sellerId,
      customerId,
      targetMonth,
      monthRange(targetMonth),
    );

    if (!invoice) {
      return {
        month: targetMonth,
        generated: false,
        message: `No invoice created for ${customer.name} in ${targetMonth}. This customer has no active deliveries, bill sales, empty jars on hold, or unpaid previous balance for this billing period.`,
      };
    }

    return {
      month: targetMonth,
      generated: true,
      invoice,
    };
  }

  private async buildAndUpsert(
    sellerId: string,
    customerId: string,
    month: string,
    range: { from: Date; periodTo: Date; endExclusive: Date },
  ) {
    const { from, periodTo, endExclusive } = range;

    const [deliveries, sales, prevUnpaid, customer, jarProductInitial, seller] =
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
          select: { jarBalance: true, pricePerJar: true },
        }),
        this.prisma.product.findFirst({
          where: { sellerId, isJarProduct: true },
          select: { price: true },
        }),
        this.prisma.seller.findUnique({
          where: { id: sellerId },
          select: {
            businessName: true,
            ownerName: true,
            phone: true,
            email: true,
            address: true,
            state: true,
            pincode: true,
            country: true,
            gstNumber: true,
            fssaiNumber: true,
            tradeLicense: true,
          },
        }),
      ]);

    if (!customer) {
      throw new NotFoundException(`Customer ${customerId} not found`);
    }

    const jarProduct =
      jarProductInitial ?? (await this.ensureJarPrice(sellerId));
    const jarPrice = jarProduct.price;

    const calculations = this.calculateInvoiceAmounts({
      deliveries,
      sales,
      prevUnpaidInvoices: prevUnpaid,
      customerPricePerJar: customer.pricePerJar,
      jarPrice,
      jarBalance: customer.jarBalance,
    });

    if (
      deliveries.length === 0 &&
      sales.length === 0 &&
      calculations.previousBalance.isZero() &&
      calculations.jarsOnHoldQuantity === 0
    ) {
      return null;
    }

    const invoiceData = {
      periodFrom: from,
      periodTo,
      jarsDeliveryQuantity: calculations.jarsDeliveryQuantity,
      jarsDeliveryRate: calculations.jarsDeliveryRate,
      jarsDeliveryTotal: calculations.jarsDeliveryTotal,
      jarsOnHoldQuantity: calculations.jarsOnHoldQuantity,
      jarsOnHoldRate: calculations.jarsOnHoldRate,
      jarsOnHoldTotal: calculations.jarsOnHoldTotal,
      productsSoldQty: calculations.productsSoldQty,
      productsSoldTotal: calculations.productsSoldTotal,
      previousBalance: calculations.previousBalance,
      totalAmount: calculations.totalAmount,
    };

    return this.prisma.$transaction(async (tx) => {
      const monthCount = await tx.invoice.count({ where: { sellerId, month } });
      const invoiceNumber = `INV-${month.replace('-', '')}-${String(monthCount + 1).padStart(4, '0')}`;

      const invoice = await tx.invoice.upsert({
        where: { customerId_month: { customerId, month } },
        create: { sellerId, customerId, month, invoiceNumber, ...invoiceData },
        update: { ...invoiceData },
        include: {
          customer: {
            select: { id: true, customerCode: true, name: true, phone: true },
          },
        },
      });

      await this.syncCustomerBalance(tx, customerId);

      await tx.customer.update({
        where: { id: customerId },
        data: { jarBalance: 0 },
      });

      return this.generateAndAttachPdf(
        tx,
        invoice,
        seller,
        sellerId,
        month,
        from,
        periodTo,
        calculations.jarsDeliveryQuantity,
        calculations.jarsDeliveryRate,
        calculations.jarsDeliveryTotal,
        calculations.jarsOnHoldQuantity,
        calculations.jarsOnHoldRate,
        calculations.jarsOnHoldTotal,
        calculations.productsSoldQty,
        calculations.productsSoldTotal,
        calculations.previousBalance,
        calculations.totalAmount,
      );
    });
  }

  private calculateInvoiceAmounts(params: {
    deliveries: { quantity: number; unitPrice: Prisma.Decimal }[];
    sales: { totalAmount: Prisma.Decimal }[];
    prevUnpaidInvoices: {
      totalAmount: Prisma.Decimal;
      payments: { amount: Prisma.Decimal }[];
    }[];
    customerPricePerJar: Prisma.Decimal;
    jarPrice: Prisma.Decimal;
    jarBalance: number;
  }) {
    const {
      deliveries,
      sales,
      prevUnpaidInvoices,
      customerPricePerJar,
      jarPrice,
      jarBalance,
    } = params;

    const jarsOnHoldQuantity = jarBalance ?? 0;
    const jarsOnHoldTotal = jarPrice.mul(jarsOnHoldQuantity);

    const jarsDeliveryQuantity = deliveries.reduce(
      (sum, d) => sum + d.quantity,
      0,
    );
    const jarsDeliveryTotal = customerPricePerJar.mul(jarsDeliveryQuantity);

    const waterDeliveryTotal = deliveries.reduce(
      (sum, d) => sum.plus(d.unitPrice.mul(d.quantity)),
      new Prisma.Decimal(0),
    );

    const productsSoldQty = sales.length;
    const productsSoldTotal = sales.reduce(
      (sum, s) => sum.plus(s.totalAmount),
      new Prisma.Decimal(0),
    );

    const previousBalance = prevUnpaidInvoices.reduce((sum, inv) => {
      const paid = inv.payments.reduce(
        (paymentSum, p) => paymentSum.plus(p.amount),
        new Prisma.Decimal(0),
      );
      return sum.plus(inv.totalAmount.minus(paid));
    }, new Prisma.Decimal(0));

    const totalAmount = waterDeliveryTotal
      .plus(productsSoldTotal)
      .plus(jarsOnHoldTotal)
      .plus(previousBalance);

    return {
      jarsDeliveryQuantity,
      jarsDeliveryRate: customerPricePerJar,
      jarsDeliveryTotal,
      jarsOnHoldQuantity,
      jarsOnHoldRate: jarPrice,
      jarsOnHoldTotal,
      productsSoldQty,
      productsSoldTotal,
      previousBalance,
      totalAmount,
    };
  }

  private async generateAndAttachPdf(
    tx: Prisma.TransactionClient,
    invoice: {
      id: string;
      invoiceNumber: string | null;
      customer: {
        name: string;
        customerCode: string | null;
        phone: string | null;
      };
    },
    seller: {
      businessName: string | null;
      ownerName: string | null;
      phone: string | null;
      email: string | null;
      address: string | null;
      state: string | null;
      pincode: string | null;
      country: string | null;
      gstNumber: string | null;
      fssaiNumber: string | null;
      tradeLicense: string | null;
    } | null,
    sellerId: string,
    month: string,
    from: Date,
    periodTo: Date,
    jarsDeliveryQuantity: number,
    jarsDeliveryRate: Prisma.Decimal,
    jarsDeliveryTotal: Prisma.Decimal,
    jarsOnHoldQuantity: number,
    jarsOnHoldRate: Prisma.Decimal,
    jarsOnHoldTotal: Prisma.Decimal,
    productsSoldQty: number,
    productsSoldTotal: Prisma.Decimal,
    previousBalance: Prisma.Decimal,
    totalAmount: Prisma.Decimal,
  ) {
    const sellerInfo = seller
      ? {
          businessName: seller.businessName,
          ownerName: seller.ownerName,
          phone: seller.phone ?? '',
          email: seller.email,
          address: seller.address,
          state: seller.state,
          pincode: seller.pincode,
          country: seller.country,
          gstNumber: seller.gstNumber,
          fssaiNumber: seller.fssaiNumber,
          tradeLicense: seller.tradeLicense,
        }
      : {
          businessName: null,
          ownerName: null,
          phone: '',
          email: null,
          address: null,
          state: null,
          pincode: null,
          country: null,
          gstNumber: null,
          fssaiNumber: null,
          tradeLicense: null,
        };

    try {
      const pdfBuffer = await this.invoicePdf.generate({
        invoiceNumber: invoice.invoiceNumber,
        customerName: invoice.customer.name,
        customerCode: invoice.customer.customerCode,
        customerPhone: invoice.customer.phone ?? '',
        month,
        periodFrom: from,
        periodTo,
        dueDate: getDueDate(month),
        jarsDeliveryQuantity,
        jarsDeliveryRate,
        jarsDeliveryTotal,
        jarsOnHoldQuantity,
        jarsOnHoldRate,
        jarsOnHoldTotal,
        productsSoldQty,
        productsSoldTotal,
        previousBalance,
        totalAmount,
        seller: sellerInfo,
      });

      const pdfPath = await this.invoiceStorage.uploadInvoicePdf(
        sellerId,
        invoice.id,
        pdfBuffer,
      );

      await tx.invoice.update({
        where: { id: invoice.id },
        data: { invoicePdfPath: pdfPath },
      });

      return { ...invoice, invoicePdfPath: pdfPath, pdfUrl: pdfPath };
    } catch (error) {
      return invoice;
    }
  }

  private async ensureJarPrice(
    sellerId: string,
  ): Promise<{ price: Prisma.Decimal }> {
    await ensureEmptyJarProduct(this.prisma, sellerId);
    const refetched = await this.prisma.product.findFirst({
      where: { sellerId, isJarProduct: true },
      select: { price: true },
    });
    if (!refetched) {
      throw new Error(
        `Jar product missing for seller ${sellerId} after ensure attempt`,
      );
    }
    return refetched;
  }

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

function monthsAgo(n: number): string {
  const timezone = process.env.TIMEZONE || 'Asia/Kolkata';
  const now = new Date();
  const local = new Date(now.toLocaleString('en-US', { timeZone: timezone }));
  let year = local.getFullYear();
  let month = local.getMonth() - n;
  while (month < 0) {
    month += 12;
    year -= 1;
  }
  return `${year}-${String(month + 1).padStart(2, '0')}`;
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

function getDueDate(month: string): Date {
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  if (!m) throw new BadRequestException(`Invalid month: ${month}`);
  const year = Number(m[1]);
  const monthIdx = Number(m[2]) - 1;
  return new Date(Date.UTC(year, monthIdx + 1, 10));
}

function dayStart(value: string): Date {
  const d = new Date(value);
  if (Number.isNaN(d.getTime()))
    throw new BadRequestException(`Invalid date: ${value}`);
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
  );
}
