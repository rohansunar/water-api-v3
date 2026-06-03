import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/services/prisma.service';
import {
  CUSTOMERS_EXIST_ON_DELETE,
  translateUniqueViolation,
} from '../delivery-day-and-area.errors';
import { CreateDeliveryDayAndAreaDto } from '../dto/create-delivery-day-and-area.dto';
import { SetCustomerCodeSeqDto } from '../dto/set-customer-code-seq.dto';
import { UpdateDeliveryDayAndAreaDto } from '../dto/update-delivery-day-and-area.dto';

@Injectable()
export class DeliveryDayAndAreaService {
  constructor(private readonly prisma: PrismaService) {}

  async create(sellerId: string, dto: CreateDeliveryDayAndAreaDto) {
    const existing = await this.prisma.deliveryDayAndArea.findFirst({
      where: { sellerId, name: dto.name, isActive: false },
    });

    if (existing) {
      return this.prisma.deliveryDayAndArea.update({
        where: { id: existing.id },
        data: { isActive: true, codePrefix: dto.codePrefix },
      });
    }

    try {
      return await this.prisma.deliveryDayAndArea.create({
        data: {
          sellerId,
          name: dto.name,
          codePrefix: dto.codePrefix,
        },
      });
    } catch (err) {
      throw translateUniqueViolation(err);
    }
  }

  list(sellerId: string) {
    return this.prisma.deliveryDayAndArea.findMany({
      where: { sellerId, isActive: true },
      orderBy: { name: 'asc' },
    });
  }

  async update(sellerId: string, id: string, dto: UpdateDeliveryDayAndAreaDto) {
    await this.assertOwned(sellerId, id);
    try {
      // `data: dto` already carries codePrefix when present (additive
      // field). No special handling needed — Prisma ignores undefined.
      return await this.prisma.deliveryDayAndArea.update({
        where: { id },
        data: dto,
      });
    } catch (err) {
      throw translateUniqueViolation(err);
    }
  }

  async softDelete(sellerId: string, id: string) {
    await this.assertOwned(sellerId, id);

    const customerCount = await this.prisma.customer.count({
      where: {
        sellerId,
        deliveryDayAndAreaId: id,
        isActive: true,
      },
    });

    if (customerCount > 0) {
      throw CUSTOMERS_EXIST_ON_DELETE;
    }

    return this.prisma.deliveryDayAndArea.update({
      where: { id },
      data: { isActive: false },
    });
  }

  /**
   * Manually set the area's next customerCode sequence.
   *
   * Why: sellers who pre-seed Excel codes (e.g. P0001..P0042) need to
   * tell the auto-generator where to resume so the next allocation
   * produces P0043 rather than P0001. KISS — we trust the seller and
   * don't try to compute a "safe" minimum; the
   * `@@unique([sellerId, customerCode])` constraint blocks any
   * accidental collision at write time.
   */
  async setNextCustomerSeq(
    sellerId: string,
    id: string,
    dto: SetCustomerCodeSeqDto,
  ) {
    await this.assertOwned(sellerId, id);
    return this.prisma.deliveryDayAndArea.update({
      where: { id },
      data: { nextCustomerSeq: dto.next },
      select: { id: true, nextCustomerSeq: true },
    });
  }

  private async assertOwned(sellerId: string, id: string) {
    const found = await this.prisma.deliveryDayAndArea.findFirst({
      where: { id, sellerId },
    });
    if (!found) throw new NotFoundException('Delivery day/area not found');
  }
}
