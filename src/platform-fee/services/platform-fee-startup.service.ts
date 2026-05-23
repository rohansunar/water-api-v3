import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { PrismaService } from '../../prisma/services/prisma.service';
import { ensureDefaultPlatformFee } from '../scripts/ensure-default-platform-fee';

@Injectable()
export class PlatformFeeStartupService implements OnApplicationBootstrap {
  private readonly logger = new Logger(PlatformFeeStartupService.name);

  constructor(private readonly prisma: PrismaService) {}

  async onApplicationBootstrap() {
    await ensureDefaultPlatformFee(this.prisma, this.logger);
  }
}
