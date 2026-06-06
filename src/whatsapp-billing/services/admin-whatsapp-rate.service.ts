import {
  BadRequestException,
  Injectable,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/services/prisma.service';
import { CreateRateDto } from '../dto/create-rate.dto';

@Injectable()
export class AdminWhatsAppRateService {
  constructor(private readonly prisma: PrismaService) {}

  async listAll() {
    const rates = await this.prisma.whatsAppRate.findMany({
      orderBy: [{ kind: 'asc' }, { effectiveFrom: 'desc' }],
    });
    return { rates };
  }

  async createRate(dto: CreateRateDto) {
    const price = new Prisma.Decimal(dto.pricePerMsg);
    if (price.lte(0)) {
      throw new BadRequestException('Price must be positive');
    }

    const rate = await this.prisma.whatsAppRate.create({
      data: {
        kind: dto.kind,
        pricePerMsg: price,
        isActive: dto.isActive ?? true,
        effectiveFrom: new Date(),
      },
    });

    return {
      message: 'Rate created successfully',
      rate,
    };
  }

  async getActiveRates() {
    const rates = await this.prisma.whatsAppRate.findMany({
      where: { isActive: true },
      orderBy: [{ kind: 'asc' }, { effectiveFrom: 'desc' }],
    });

    const rateMap = new Map<string, (typeof rates)[number]>();
    for (const rate of rates) {
      if (!rateMap.has(rate.kind)) {
        rateMap.set(rate.kind, rate);
      }
    }

    return {
      rates: Array.from(rateMap.values()),
    };
  }
}
