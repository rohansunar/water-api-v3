import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PaymentType, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/services/prisma.service';
import { ensureEmptyJarProduct } from '../../product/jar-product.util';
import {
  WhatsAppNotificationService,
  WhatsAppSendResult,
} from '../../whatsapp/services/whatsapp-notification.service';
import { ListInvoiceQueryDto } from '../dto/list-invoice.dto';
import { BulkSendWhatsAppDto } from '../dto/bulk-send-whatsapp.dto';
import { InvoiceStorageService } from './invoice-storage.service';
import { InvoicePdfService } from './invoice-pdf.service';

@Injectable()
export class InvoiceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly invoiceStorage: InvoiceStorageService,
    private readonly invoicePdf: InvoicePdfService,
    private readonly whatsappNotification: WhatsAppNotificationService,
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

  async getOne(sellerId: string, id: string) {
    const invoice = await this.prisma.invoice.findFirst({
      where: { id, sellerId },
      include: {
        customer: true,
        payments: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!invoice) throw new NotFoundException('Invoice not found');
    const enriched = await this.enrichWithLineItems(sellerId, invoice);
    return {
      ...enriched,
      pdfUrl: invoice.invoicePdfPath ?? null,
    };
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

    const jarProduct =
      jarProductInitial ?? (await this.ensureJarPrice(sellerId));
    const jarPrice = jarProduct.price;

    const jarsDeliveryRate = customer!.pricePerJar;
    const jarsOnHoldRate = jarPrice;

    const jarsOnHoldQuantity = customer?.jarBalance ?? 0;
    const jarsOnHoldTotal = jarsOnHoldRate.mul(jarsOnHoldQuantity);

    const jarsDeliveryQuantity = deliveries.reduce((s, d) => s + d.quantity, 0);
    const jarsDeliveryTotal = jarsDeliveryRate.mul(jarsDeliveryQuantity);

    const waterDeliveryTotal = deliveries.reduce(
      (s, d) => s.plus(d.unitPrice.mul(d.quantity)),
      new Prisma.Decimal(0),
    );

    const productsSoldQty = sales.length;
    const productsSoldTotal = sales.reduce(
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
      .plus(productsSoldTotal)
      .plus(jarsOnHoldTotal)
      .plus(previousBalance);

    if (
      deliveries.length === 0 &&
      sales.length === 0 &&
      previousBalance.isZero() &&
      jarsOnHoldQuantity === 0
    ) {
      return null;
    }

    const invoiceData = {
      periodFrom: from,
      periodTo,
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
    };

    return this.prisma.$transaction(async (tx) => {
      const monthCount = await tx.invoice.count({
        where: { sellerId, month },
      });
      const invoiceNumber = `INV-${month.replace('-', '')}-${String(monthCount + 1).padStart(4, '0')}`;

      const invoice = await tx.invoice.upsert({
        where: { customerId_month: { customerId, month } },
        create: {
          sellerId,
          customerId,
          month,
          invoiceNumber,
          ...invoiceData,
        },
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

      try {
        const pdfBuffer = await this.invoicePdf.generate({
          invoiceNumber: invoice.invoiceNumber,
          customerName: invoice.customer.name,
          customerCode: invoice.customer.customerCode,
          customerPhone: invoice.customer.phone,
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
          adjustments: undefined,
          totalAmount,
          seller: seller
            ? {
                businessName: seller.businessName,
                ownerName: seller.ownerName,
                phone: seller.phone,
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
              },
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

        return {
          ...invoice,
          invoicePdfPath: pdfPath,
          pdfUrl: pdfPath,
        };
      } catch {
        return invoice;
      }
    });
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

  async sendWhatsAppNotification(
    sellerId: string,
    invoiceId: string,
  ): Promise<WhatsAppSendResult> {
    return this.whatsappNotification.sendInvoiceNotification(
      sellerId,
      invoiceId,
    );
  }

  async bulkSendWhatsApp(sellerId: string, dto: BulkSendWhatsAppDto) {
    const targetMonth = dto.month ?? monthsAgo(1);

    const where: Prisma.InvoiceWhereInput = {
      sellerId,
      month: targetMonth,
    };
    if (dto.customerIds && dto.customerIds.length > 0) {
      where.customerId = { in: dto.customerIds };
    }

    const invoices = await this.prisma.invoice.findMany({
      where,
      select: { id: true, whatsappSentAt: true },
      take: 200,
    });

    const results: Array<{
      invoiceId: string;
      success: boolean;
      status: string;
      messageId?: string;
      chargedAmount?: string;
      error?: string;
    }> = [];

    for (const invoice of invoices) {
      if (invoice.whatsappSentAt) {
        continue;
      }

      try {
        const sendResult =
          await this.whatsappNotification.sendInvoiceNotification(
            sellerId,
            invoice.id,
          );
        results.push({
          invoiceId: invoice.id,
          success: sendResult.success,
          status: sendResult.status,
          messageId: sendResult.messageId,
          chargedAmount: sendResult.chargedAmount,
          error: sendResult.error,
        });
        continue;
      } catch (error) {
        const message = (error as Error)?.message ?? 'Unknown error';
        results.push({
          invoiceId: invoice.id,
          success: false,
          status: 'FAILED',
          error: message,
        });
      }
    }

    const sent = results.filter((item) => item.success);
    const failed = results.filter((item) => !item.success);

    return {
      queued: invoices.length,
      sent: sent.length,
      failed: failed.length,
      results,
    };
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
