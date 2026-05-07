import {
  BadRequestException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { createHmac, randomInt } from 'crypto';
import { PrismaService } from '../../prisma/services/prisma.service';

const OTP_TTL_MINUTES = 5;
const OTP_MAX_ATTEMPTS = 5;

@Injectable()
export class OtpService {
  private readonly logger = new Logger(OtpService.name);
  private readonly secret =
    process.env.OTP_HMAC_SECRET ?? 'dev-otp-secret-change-me';

  constructor(private readonly prisma: PrismaService) {}

  async issue(phone: string, role: UserRole): Promise<void> {
    const code = randomInt(100000, 1000000).toString();
    const codeHash = this.hash(phone, role, code);
    const expiresAt = new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000);

    await this.prisma.otpCode.create({
      data: { phone, role, codeHash, expiresAt },
    });

    if (process.env.NODE_ENV !== 'production') {
      this.logger.log(
        `OTP for ${role} ${phone}: ${code} (expires in ${OTP_TTL_MINUTES}m)`,
      );
    }
    // TODO: integrate SMS / WhatsApp gateway here
  }

  async verify(phone: string, role: UserRole, code: string): Promise<void> {
    const record = await this.prisma.otpCode.findFirst({
      where: { phone, role, consumedAt: null },
      orderBy: { createdAt: 'desc' },
    });

    if (!record) throw new UnauthorizedException('No OTP requested');
    if (record.expiresAt < new Date())
      throw new UnauthorizedException('OTP expired');
    if (record.attempts >= OTP_MAX_ATTEMPTS) {
      throw new UnauthorizedException('Too many attempts');
    }

    const expected = this.hash(phone, role, code);
    if (record.codeHash !== expected) {
      await this.prisma.otpCode.update({
        where: { id: record.id },
        data: { attempts: { increment: 1 } },
      });
      throw new UnauthorizedException('Invalid OTP');
    }

    await this.prisma.otpCode.update({
      where: { id: record.id },
      data: { consumedAt: new Date() },
    });
  }

  private hash(phone: string, role: UserRole, code: string): string {
    return createHmac('sha256', this.secret)
      .update(`${phone}:${role}:${code}`)
      .digest('hex');
  }
}
