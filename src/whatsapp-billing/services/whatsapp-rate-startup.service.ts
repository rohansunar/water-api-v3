import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Prisma, WhatsAppMessageKind } from '@prisma/client';
import { PrismaService } from '../../prisma/services/prisma.service';

const DEFAULT_RATES = [
  {
    kind: WhatsAppMessageKind.DELIVERY,
    pricePerMsg: new Prisma.Decimal(0.3),
  },
  {
    kind: WhatsAppMessageKind.SALE,
    pricePerMsg: new Prisma.Decimal(0.3),
  },
  {
    kind: WhatsAppMessageKind.INVOICE,
    pricePerMsg: new Prisma.Decimal(1.0),
  },
  {
    kind: WhatsAppMessageKind.OTP,
    pricePerMsg: new Prisma.Decimal(0.0),
  },
  {
    kind: WhatsAppMessageKind.NOTIFICATION,
    pricePerMsg: new Prisma.Decimal(0.5),
  },
  {
    kind: WhatsAppMessageKind.OTHER,
    pricePerMsg: new Prisma.Decimal(0.5),
  },
];

@Injectable()
export class WhatsAppRateStartupService implements OnApplicationBootstrap {
  private readonly logger = new Logger(WhatsAppRateStartupService.name);

  constructor(private readonly prisma: PrismaService) {}

  async onApplicationBootstrap() {
    for (const rate of DEFAULT_RATES) {
      const existing = await this.prisma.whatsAppRate.findFirst({
        where: { kind: rate.kind, isActive: true },
      });

      if (!existing) {
        await this.prisma.whatsAppRate.create({ data: rate });
        this.logger.log(
          `Created default WhatsApp rate for ${rate.kind}: ₹${rate.pricePerMsg}`,
        );
      }
    }
  }
}
