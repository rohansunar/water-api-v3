import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/services/prisma.service';
import { UpdatePlatformFeeDto } from '../dto/update-platform-fee.dto';

export interface ActiveFeeConfig {
  deliveryFeePct: Prisma.Decimal;
  saleFeePct: Prisma.Decimal;
  whatsappFee: Prisma.Decimal;
}

const ZERO = new Prisma.Decimal(0);
const HUNDRED = new Prisma.Decimal(100);

@Injectable()
export class PlatformFeeService {
  constructor(private readonly prisma: PrismaService) {}

  async getActive(): Promise<ActiveFeeConfig> {
    const current = await this.prisma.platformFee.findFirst({
      where: { isActive: true },
      orderBy: { effectiveFrom: 'desc' },
    });
    if (!current) {
      return {
        deliveryFeePct: ZERO,
        saleFeePct: ZERO,
        whatsappFee: ZERO,
      };
    }
    return {
      deliveryFeePct: current.deliveryFeePct,
      saleFeePct: current.saleFeePct,
      whatsappFee: current.whatsappFee,
    };
  }

  async getCurrent() {
    const current = await this.prisma.platformFee.findFirst({
      where: { isActive: true },
      orderBy: { effectiveFrom: 'desc' },
    });
    return current ?? null;
  }

  async upsertActive(dto: UpdatePlatformFeeDto) {
    const existing = await this.prisma.platformFee.findFirst({
      where: { isActive: true },
      orderBy: { effectiveFrom: 'desc' },
    });

    const deliveryFeePct =
      dto.deliveryFeePct !== undefined
        ? new Prisma.Decimal(dto.deliveryFeePct)
        : (existing?.deliveryFeePct ?? ZERO);
    const saleFeePct =
      dto.saleFeePct !== undefined
        ? new Prisma.Decimal(dto.saleFeePct)
        : (existing?.saleFeePct ?? ZERO);
    const whatsappFee =
      dto.whatsappFee !== undefined
        ? new Prisma.Decimal(dto.whatsappFee)
        : (existing?.whatsappFee ?? ZERO);

    return this.prisma.$transaction(async (tx) => {
      if (existing) {
        await tx.platformFee.update({
          where: { id: existing.id },
          data: { isActive: false },
        });
      }
      return tx.platformFee.create({
        data: {
          deliveryFeePct,
          saleFeePct,
          whatsappFee,
          isActive: true,
          effectiveFrom: new Date(),
        },
      });
    });
  }

  feeFor(base: Prisma.Decimal, pct: Prisma.Decimal): Prisma.Decimal {
    if (pct.equals(ZERO) || base.equals(ZERO)) return ZERO;
    return base.mul(pct).div(HUNDRED);
  }
}
