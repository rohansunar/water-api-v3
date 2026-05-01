import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateProductSaleDto } from './dto/create-product-sale.dto';
import { ListProductSaleQueryDto } from './dto/list-product-sale.dto';

@Injectable()
export class ProductSaleService {
  constructor(private readonly prisma: PrismaService) {}

  async record(sellerId: string, dto: CreateProductSaleDto) {
    const [customer, rider, product] = await Promise.all([
      this.prisma.customer.findFirst({ where: { id: dto.customerId, sellerId } }),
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

    return this.prisma.productSale.create({
      data: {
        sellerId,
        customerId: customer.id,
        ...(rider ? { riderId: rider.id } : {}),
        productId: product.id,
        date: parseDate(dto.date),
        quantity: dto.quantity,
        paymentType: dto.paymentType,
        unitPrice,
        totalAmount,
      },
    });
  }

  list(sellerId: string, q: ListProductSaleQueryDto) {
    const where: Prisma.ProductSaleWhereInput = { sellerId };
    if (q.customerId) where.customerId = q.customerId;
    if (q.riderId) where.riderId = q.riderId;
    if (q.paymentType) where.paymentType = q.paymentType;
    if (q.date) {
      where.date = parseDate(q.date);
    } else if (q.from || q.to) {
      where.date = {};
      if (q.from) where.date.gte = parseDate(q.from);
      if (q.to) where.date.lte = parseDate(q.to);
    }
    return this.prisma.productSale.findMany({
      where,
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take: 500,
      include: { product: { select: { id: true, name: true } } },
    });
  }
}

function parseDate(value: string): Date {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new BadRequestException(`Invalid date: ${value}`);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}
