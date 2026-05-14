import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/services/prisma.service';
import {
  buildPaginated,
  Paginated,
  resolvePagination,
} from '../../utils/pagination.util';
import { AdminListSellerQueryDto } from '../dto/admin-list-seller.dto';

@Injectable()
export class AdminSellerService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: AdminListSellerQueryDto): Promise<Paginated<unknown>> {
    const params = resolvePagination(query);

    const where: Prisma.SellerWhereInput = {};
    if (query.isActive !== undefined) where.isActive = query.isActive;
    if (query.search) {
      where.OR = [
        { businessName: { contains: query.search, mode: 'insensitive' } },
        { ownerName: { contains: query.search, mode: 'insensitive' } },
        { phone: { contains: query.search, mode: 'insensitive' } },
        { email: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await this.prisma.$transaction([
      this.prisma.seller.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }],
        skip: params.skip,
        take: params.limit,
      }),
      this.prisma.seller.count({ where }),
    ]);

    return buildPaginated(data, total, query);
  }
}
