import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/services/prisma.service';
import { dayRange } from '../../utils/date-range.util';
import {
  buildPaginated,
  Paginated,
  resolvePagination,
} from '../../utils/pagination.util';
import { AdminListDeliveryQueryDto } from '../dto/admin-list-delivery.dto';

@Injectable()
export class AdminDeliveryService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: AdminListDeliveryQueryDto): Promise<Paginated<unknown>> {
    const params = resolvePagination(query);

    const where: Prisma.DeliveryWhereInput = {};
    if (query.sellerId) where.sellerId = query.sellerId;
    if (query.customerId) where.customerId = query.customerId;
    if (query.riderId) where.riderId = query.riderId;
    if (query.deliveryDayAndAreaId) {
      where.customer = {
        deliveryDayAndAreaId: query.deliveryDayAndAreaId,
      };
    }
    if (query.date) {
      const { dayStart, dayEndExclusive } = dayRange(query.date);
      where.deliveryDate = { gte: dayStart, lt: dayEndExclusive };
    } else if (query.from || query.to) {
      const range: Prisma.DateTimeFilter = {};
      if (query.from) range.gte = dayRange(query.from).dayStart;
      if (query.to) range.lt = dayRange(query.to).dayEndExclusive;
      where.deliveryDate = range;
    }

    const [data, total] = await this.prisma.$transaction([
      this.prisma.delivery.findMany({
        where,
        orderBy: [{ deliveryDate: 'desc' }, { createdAt: 'desc' }],
        skip: params.skip,
        take: params.limit,
        include: {
          // customerCode included so admin delivery rows show the
          // seller's Excel-style customer ID alongside name/phone.
          customer: {
            select: {
              id: true,
              customerCode: true,
              name: true,
              phone: true,
              deliveryDayAndAreaId: true,
            },
          },
          rider: { select: { id: true, name: true, phone: true } },
          seller: {
            select: { id: true, businessName: true, ownerName: true },
          },
        },
      }),
      this.prisma.delivery.count({ where }),
    ]);

    return buildPaginated(data, total, query);
  }
}
