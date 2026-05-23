import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/services/prisma.service';

@Injectable()
export class PlatformFeeStartupService implements OnApplicationBootstrap {
  private readonly logger = new Logger(PlatformFeeStartupService.name);

  constructor(private readonly prisma: PrismaService) {}

  async onApplicationBootstrap() {
    const existingCount = await this.prisma.platformFee.count();
    if (existingCount > 0) return;

    await this.prisma.platformFee.create({
      data: {
        deliveryFeePct: new Prisma.Decimal(5),
        saleFeePct: new Prisma.Decimal(5),
        whatsappFee: new Prisma.Decimal(1500),
        isActive: true,
        effectiveFrom: new Date(),
      },
    });

    this.logger.log(
      'Seeded default PlatformFee (saleFeePct=5, deliveryFeePct=5, whatsappMonthlyFee=1500).',
    );
  }
}

