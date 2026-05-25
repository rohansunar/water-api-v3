import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/services/prisma.service';
import { dayRange } from '../../utils/date-range.util';
import {
  buildPaginated,
  Paginated,
  resolvePagination,
} from '../../utils/pagination.util';
import { AdminListProductSaleQueryDto } from '../dto/admin-list-product-sale.dto';

@Injectable()
export class AdminProductSaleService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: AdminListProductSaleQueryDto): Promise<Paginated<unknown>> {
    const params = resolvePagination(query);

    const where: Prisma.SaleWhereInput = {};
    if (query.sellerId) where.sellerId = query.sellerId;
    if (query.customerId) where.customerId = query.customerId;
    if (query.riderId) where.riderId = query.riderId;
    if (query.productId) where.productId = query.productId;
    if (query.paymentType) where.paymentType = query.paymentType;
    if (query.date) {
      const { dayStart, dayEndExclusive } = dayRange(query.date);
      where.date = { gte: dayStart, lt: dayEndExclusive };
    } else if (query.from || query.to) {
      where.date = {};
      if (query.from) where.date.gte = dayRange(query.from).dayStart;
      if (query.to) where.date.lt = dayRange(query.to).dayEndExclusive;
    }

    const [data, total] = await this.prisma.$transaction([
      this.prisma.sale.findMany({
        where,
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        skip: params.skip,
        take: params.limit,
        include: {
          product: { select: { id: true, name: true } },
          // customerCode included so admin sale rows show the seller's
          // Excel-style customer ID alongside name/phone.
          customer: {
            select: { id: true, customerCode: true, name: true, phone: true },
          },
          rider: { select: { id: true, name: true, phone: true } },
          seller: {
            select: { id: true, businessName: true, ownerName: true },
          },
        },
      }),
      this.prisma.sale.count({ where }),
    ]);

    return buildPaginated(data, total, query);
  }
}
