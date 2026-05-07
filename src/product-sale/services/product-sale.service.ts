import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/services/prisma.service';
import { CreateProductSaleDto } from '../dto/create-product-sale.dto';
import { ListProductSaleQueryDto } from '../dto/list-product-sale.dto';

@Injectable()
export class ProductSaleService {
  constructor(private readonly prisma: PrismaService) {}

  async record(sellerId: string, dto: CreateProductSaleDto) {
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

    return this.prisma.sale.create({
      data: {
        sellerId,
        customerId: customer.id,
        ...(rider ? { riderId: rider.id } : {}),
        productId: product.id,
        quantity: dto.quantity,
        paymentType: dto.paymentType,
        unitPrice,
        totalAmount,
      },
    });
  }

  list(sellerId: string, q: ListProductSaleQueryDto) {
    const where: Prisma.SaleWhereInput = { sellerId };
    if (q.customerId) where.customerId = q.customerId;
    if (q.riderId) where.riderId = q.riderId;
    if (q.paymentType) where.paymentType = q.paymentType;
    if (q.date) {
      const { dayStart, dayEndExclusive } = dayRange(q.date);
      where.date = { gte: dayStart, lt: dayEndExclusive };
    } else if (q.from || q.to) {
      where.date = {};
      if (q.from) where.date.gte = dayRange(q.from).dayStart;
      if (q.to) where.date.lt = dayRange(q.to).dayEndExclusive;
    }
    return this.prisma.sale.findMany({
      where,
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take: 500,
      include: { product: { select: { id: true, name: true } } },
    });
  }
}

function dayRange(value: string): { dayStart: Date; dayEndExclusive: Date } {
  const d = new Date(value);
  if (Number.isNaN(d.getTime()))
    throw new BadRequestException(`Invalid date: ${value}`);
  const dayStart = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
  );
  const dayEndExclusive = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
  return { dayStart, dayEndExclusive };
}
