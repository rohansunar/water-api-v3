import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AuditAction,
  AuditEntityType,
  PaymentType,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../../prisma/services/prisma.service';
import { AuditLogService } from '../../audit-log/services/audit-log.service';
import { AuditActor } from '../../audit-log/audit-log.types';
import { PlatformFeeService } from '../../platform-fee/services/platform-fee.service';
import { PlatformFeeLedgerService } from '../../platform-fee/services/platform-fee-ledger.service';
import { DayRange, dayRange } from '../../utils/date-range.util';
import { Period, periodRange } from '../../utils/period-range.util';
import { diffSnapshot, saleSnapshot } from '../../utils/audit-snapshot.util';
import { CreateProductSaleDto } from '../dto/create-product-sale.dto';
import { ListProductSaleQueryDto } from '../dto/list-product-sale.dto';
import { ProductSaleSummaryQueryDto } from '../dto/product-sale-summary.dto';
import { UpdateProductSaleDto } from '../dto/update-product-sale.dto';

interface DateFilterInput {
  date?: string;
  from?: string;
  to?: string;
  period?: Period;
  periodOf?: string;
}

@Injectable()
export class ProductSaleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly platformFee: PlatformFeeService,
    private readonly ledger: PlatformFeeLedgerService,
    private readonly auditLog: AuditLogService,
  ) {}

  async record(sellerId: string, dto: CreateProductSaleDto, actor: AuditActor) {
    const [customer, rider, product] = await Promise.all([
      this.prisma.customer.findFirst({
        where: { id: dto.customerId, sellerId },
      }),
      dto.riderId
        ? this.prisma.rider.findFirst({ where: { id: dto.riderId, sellerId } })
        : Promise.resolve(null),
      this.prisma.product.findFirst({ where: { id: dto.productId, sellerId } }),
    ]);
    if (!customer) throw new NotFoundException('Customer not found');
    if (dto.riderId && !rider) throw new NotFoundException('Rider not found');
    if (!product) throw new NotFoundException('Product not found');
    if (!product.isActive) throw new BadRequestException('Product is inactive');

    const unitPrice = new Prisma.Decimal(dto.unitPrice ?? product.price);
    const totalAmount = unitPrice.mul(dto.quantity);
    const { saleFeePct } = await this.platformFee.getActive();
    const platformFeeAmount = this.platformFee.feeFor(totalAmount, saleFeePct);

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.sale.create({
        data: {
          sellerId,
          customerId: customer.id,
          ...(rider ? { riderId: rider.id } : {}),
          productId: product.id,
          quantity: dto.quantity,
          paymentType: dto.paymentType,
          unitPrice,
          totalAmount,
          platformFeePct: saleFeePct,
          platformFeeAmount,
        },
      });

      await this.ledger.recordSaleCharge(
        tx,
        sellerId,
        created.id,
        created.platformFeeAmount,
      );

      await this.auditLog.record(
        {
          sellerId,
          entityType: AuditEntityType.SALE,
          entityId: created.id,
          action: AuditAction.CREATED,
          actor,
          snapshot: saleSnapshot(created),
        },
        tx,
      );

      return created;
    });
  }

  async update(
    sellerId: string,
    id: string,
    dto: UpdateProductSaleDto,
    actor: AuditActor,
  ) {
    const existing = await this.prisma.sale.findFirst({
      where: { id, sellerId },
    });
    if (!existing) throw new NotFoundException('Sale not found');

    const data: Prisma.SaleUpdateInput = {};
    const quantity = dto.quantity ?? existing.quantity;
    const unitPrice =
      dto.unitPrice !== undefined
        ? new Prisma.Decimal(dto.unitPrice)
        : existing.unitPrice;

    if (dto.quantity !== undefined) data.quantity = quantity;
    if (dto.unitPrice !== undefined) data.unitPrice = unitPrice;
    if (dto.paymentType !== undefined) data.paymentType = dto.paymentType;

    let nextTotalAmount = existing.totalAmount;
    if (dto.quantity !== undefined || dto.unitPrice !== undefined) {
      nextTotalAmount = unitPrice.mul(quantity);
      data.totalAmount = nextTotalAmount;
      data.platformFeeAmount = this.platformFee.feeFor(
        nextTotalAmount,
        existing.platformFeePct,
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.sale.update({ where: { id }, data });

      if (dto.quantity !== undefined || dto.unitPrice !== undefined) {
        const delta = updated.platformFeeAmount.minus(
          existing.platformFeeAmount,
        );
        await this.ledger.adjustSale(tx, sellerId, id, delta);
      }

      const before = saleSnapshot(existing);
      const after = saleSnapshot(updated);
      await this.auditLog.record(
        {
          sellerId,
          entityType: AuditEntityType.SALE,
          entityId: updated.id,
          action: AuditAction.UPDATED,
          actor,
          snapshot: after,
          changes: diffSnapshot(before, after),
        },
        tx,
      );

      return updated;
    });
  }

  async remove(sellerId: string, id: string, actor: AuditActor) {
    const existing = await this.prisma.sale.findFirst({
      where: { id, sellerId },
    });
    if (!existing) throw new NotFoundException('Sale not found');

    await this.prisma.$transaction(async (tx) => {
      await tx.sale.delete({ where: { id } });
      await this.ledger.reverseSale(
        tx,
        sellerId,
        id,
        existing.platformFeeAmount,
      );
      await this.auditLog.record(
        {
          sellerId,
          entityType: AuditEntityType.SALE,
          entityId: id,
          action: AuditAction.DELETED,
          actor,
          snapshot: saleSnapshot(existing),
        },
        tx,
      );
    });

    return { id, deleted: true };
  }

  list(sellerId: string, q: ListProductSaleQueryDto) {
    const where: Prisma.SaleWhereInput = { sellerId };
    if (q.customerId) where.customerId = q.customerId;
    if (q.riderId) where.riderId = q.riderId;
    if (q.paymentType) where.paymentType = q.paymentType;

    if (q.search) {
      const term = q.search.trim();
      where.customer = {
        OR: [
          { name: { contains: term, mode: 'insensitive' } },
          { nameLocal: { contains: term, mode: 'insensitive' } },
          { phone: { contains: term, mode: 'insensitive' } },
          { customerCode: { contains: term, mode: 'insensitive' } },
        ],
      };
    }

    const range = this.resolveDateFilter(q);
    if (range) where.date = { gte: range.dayStart, lt: range.dayEndExclusive };

    return this.prisma.sale.findMany({
      where,
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take: 500,
      include: {
        product: { select: { id: true, name: true } },
        customer: {
          select: { name: true, nameLocal: true, phone: true, customerCode: true },
        },
      },
    });
  }

  async summary(sellerId: string, q: ProductSaleSummaryQueryDto) {
    const where: Prisma.SaleWhereInput = { sellerId };
    if (q.customerId) where.customerId = q.customerId;
    if (q.riderId) where.riderId = q.riderId;
    if (q.productId) where.productId = q.productId;
    if (q.paymentType) where.paymentType = q.paymentType;

    const range = this.resolveDateFilter(q);
    if (range) where.date = { gte: range.dayStart, lt: range.dayEndExclusive };

    const sales = await this.prisma.sale.findMany({
      where,
      select: {
        quantity: true,
        totalAmount: true,
        paymentType: true,
        platformFeeAmount: true,
      },
    });

    const totalQuantity = sales.reduce((s, p) => s + p.quantity, 0);
    const cashSales = sales
      .filter((s) => s.paymentType === PaymentType.CASH)
      .reduce((s, p) => s.plus(p.totalAmount), new Prisma.Decimal(0));
    const billSales = sales
      .filter((s) => s.paymentType === PaymentType.BILL)
      .reduce((s, p) => s.plus(p.totalAmount), new Prisma.Decimal(0));
    const platformFees = sales.reduce(
      (s, p) => s.plus(p.platformFeeAmount),
      new Prisma.Decimal(0),
    );

    return {
      range: this.describeRange(q, range),
      totalRecords: sales.length,
      totalQuantity,
      cashSales: cashSales.toFixed(2),
      billSales: billSales.toFixed(2),
      totalAmount: cashSales.plus(billSales).toFixed(2),
      platformFees: platformFees.toFixed(2),
    };
  }

  private resolveDateFilter(q: DateFilterInput): DayRange | null {
    if (q.period) return periodRange(q.period, q.periodOf);
    if (q.date) return dayRange(q.date);
    if (q.from || q.to) {
      const start = q.from ? dayRange(q.from).dayStart : new Date(0);
      const end = q.to
        ? dayRange(q.to).dayEndExclusive
        : new Date(8640000000000000);
      return { dayStart: start, dayEndExclusive: end };
    }
    return null;
  }

  private describeRange(q: DateFilterInput, range: DayRange | null) {
    if (!range) return { type: 'all' as const };
    const fromIso = range.dayStart.toISOString().slice(0, 10);
    const toIso = new Date(range.dayEndExclusive.getTime() - 1)
      .toISOString()
      .slice(0, 10);
    if (q.period) {
      return { type: q.period, from: fromIso, to: toIso };
    }
    if (q.date) return { type: 'day' as const, from: fromIso, to: toIso };
    return { type: 'custom' as const, from: fromIso, to: toIso };
  }
}
