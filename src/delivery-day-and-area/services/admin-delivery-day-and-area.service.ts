import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/services/prisma.service';
import { translateUniqueViolation } from '../delivery-day-and-area.errors';
import { AdminCreateDeliveryDayAndAreaDto } from '../dto/admin-create-delivery-day-and-area.dto';
import { AdminListDeliveryDayAndAreaQueryDto } from '../dto/admin-list-delivery-day-and-area.dto';
import { AdminUpdateDeliveryDayAndAreaDto } from '../dto/admin-update-delivery-day-and-area.dto';

@Injectable()
export class AdminDeliveryDayAndAreaService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: AdminCreateDeliveryDayAndAreaDto) {
    try {
      return await this.prisma.deliveryDayAndArea.create({
        data: { sellerId: dto.sellerId, name: dto.name },
      });
    } catch (err) {
      throw translateUniqueViolation(err);
    }
  }

  list(query: AdminListDeliveryDayAndAreaQueryDto) {
    const where: Prisma.DeliveryDayAndAreaWhereInput = {};
    if (query.sellerId) where.sellerId = query.sellerId;
    if (query.isActive !== undefined) where.isActive = query.isActive;

    return this.prisma.deliveryDayAndArea.findMany({
      where,
      orderBy: [{ sellerId: 'asc' }, { name: 'asc' }],
    });
  }

  async getOne(id: string) {
    const found = await this.prisma.deliveryDayAndArea.findUnique({
      where: { id },
    });
    if (!found) throw new NotFoundException('Delivery day/area not found');
    return found;
  }

  async update(id: string, dto: AdminUpdateDeliveryDayAndAreaDto) {
    await this.getOne(id);
    try {
      return await this.prisma.deliveryDayAndArea.update({
        where: { id },
        data: dto,
      });
    } catch (err) {
      throw translateUniqueViolation(err);
    }
  }

  async softDelete(id: string) {
    await this.getOne(id);
    return this.prisma.deliveryDayAndArea.update({
      where: { id },
      data: { isActive: false },
    });
  }
}
