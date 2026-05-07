import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateDeliveryDayAndAreaDto } from './dto/create-delivery-day-and-area.dto';
import { UpdateDeliveryDayAndAreaDto } from './dto/update-delivery-day-and-area.dto';

@Injectable()
export class DeliveryDayAndAreaService {
  constructor(private readonly prisma: PrismaService) {}

  async create(sellerId: string, dto: CreateDeliveryDayAndAreaDto) {
    try {
      return await this.prisma.deliveryDayAndArea.create({
        data: { sellerId, name: dto.name },
      });
    } catch (err) {
      throw this.translateUniqueViolation(err);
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
      throw this.translateUniqueViolation(err);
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

  private translateUniqueViolation(err: unknown): unknown {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === 'P2002'
    ) {
      return new ConflictException('Delivery day/area name already exists');
    }
    return err;
  }
}
