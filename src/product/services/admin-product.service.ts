import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/services/prisma.service';
import {
  buildPaginated,
  Paginated,
  resolvePagination,
} from '../../utils/pagination.util';
import { AdminListProductQueryDto } from '../dto/admin-list-product.dto';

@Injectable()
export class AdminProductService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: AdminListProductQueryDto): Promise<Paginated<unknown>> {
    const params = resolvePagination(query);

    const where: Prisma.ProductWhereInput = {};
    if (query.sellerId) where.sellerId = query.sellerId;
    if (query.isActive !== undefined) where.isActive = query.isActive;
    if (query.search) {
      where.name = { contains: query.search, mode: 'insensitive' };
    }

    const [data, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }],
        skip: params.skip,
        take: params.limit,
        include: {
          seller: {
            select: {
              id: true,
              businessName: true,
              ownerName: true,
              phone: true,
            },
          },
        },
      }),
      this.prisma.product.count({ where }),
    ]);

    return buildPaginated(data, total, query);
  }
}
