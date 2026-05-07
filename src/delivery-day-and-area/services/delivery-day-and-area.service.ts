import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/services/prisma.service';
import { translateUniqueViolation } from '../delivery-day-and-area.errors';
import { CreateDeliveryDayAndAreaDto } from '../dto/create-delivery-day-and-area.dto';
import { UpdateDeliveryDayAndAreaDto } from '../dto/update-delivery-day-and-area.dto';

@Injectable()
export class DeliveryDayAndAreaService {
  constructor(private readonly prisma: PrismaService) {}

  async create(sellerId: string, dto: CreateDeliveryDayAndAreaDto) {
    try {
      return await this.prisma.deliveryDayAndArea.create({
        data: { sellerId, name: dto.name },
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
    return this.prisma.deliveryDayAndArea.update({
      where: { id },
      data: { isActive: false },
    });
  }

  private async assertOwned(sellerId: string, id: string) {
    const found = await this.prisma.deliveryDayAndArea.findFirst({
      where: { id, sellerId },
    });
    if (!found) throw new NotFoundException('Delivery day/area not found');
  }
}
