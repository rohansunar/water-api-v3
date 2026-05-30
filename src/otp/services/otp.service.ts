import {
  BadRequestException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { createHmac, randomInt } from 'crypto';
import { PrismaService } from '../../prisma/services/prisma.service';
import { SmsService } from './sms.service';

const OTP_TTL_MINUTES = 5;
const OTP_MAX_ATTEMPTS = 5;
const OTP_LOCKOUT_MINUTES = 2;

const ERROR_MESSAGES = {
  NO_OTP_REQUESTED: 'Please request an OTP first',
  OTP_EXPIRED: 'OTP has expired. Please request a new code',
  INVALID_OTP: 'Incorrect code. Please try again',
  RATE_LIMITED: (minutes: number) =>
    `Too many OTP requests. Please wait ${minutes} minutes before requesting a new OTP.`,
  LOCKED_OUT: (remainingTime: string) =>
    `Too many failed attempts. Please wait ${remainingTime} before requesting a new OTP.`,
} as const;

@Injectable()
export class OtpService {
  private readonly logger = new Logger(OtpService.name);
  private readonly secret =
    process.env.OTP_HMAC_SECRET ?? 'dev-otp-secret-change-me';

  constructor(
    private readonly prisma: PrismaService,
    private readonly smsService: SmsService,
  ) {}

  async issue(phone: string, role: UserRole): Promise<void> {
    await this.checkRateLimit(phone, role);

    const existing = await this.prisma.otpCode.findFirst({
      where: { phone, role, consumedAt: null },
      orderBy: { createdAt: 'desc' },
    });

    const now = new Date();
    const attempts = existing ? existing.attempts + 1 : 1;

    if (attempts > OTP_MAX_ATTEMPTS) {
      await this.lockOutUser(existing, phone, role, now);
      throw new BadRequestException(
        ERROR_MESSAGES.RATE_LIMITED(OTP_LOCKOUT_MINUTES),
      );
    }

    const code = randomInt(100000, 1000000).toString();
    const codeHash = this.hash(phone, role, code);
    const expiresAt = new Date(now.getTime() + OTP_TTL_MINUTES * 60 * 1000);

    await this.upsertOtpRecord(
      existing,
      phone,
      role,
      codeHash,
      expiresAt,
      attempts,
    );

    if (process.env.NODE_ENV !== 'production') {
      this.logger.log(
        `OTP for ${role} ${phone}: ${code} (expires in ${OTP_TTL_MINUTES}m)`,
      );
    }

    const smsSent = await this.smsService.sendOtp(phone, code);
    if (!smsSent && this.smsService.isEnabled()) {
      this.logger.warn(`Failed to send SMS to ${phone}, but OTP was created`);
    }
  }

  async verify(phone: string, role: UserRole, code: string): Promise<void> {
    const record = await this.prisma.otpCode.findFirst({
      where: { phone, role, consumedAt: null },
      orderBy: { createdAt: 'desc' },
    });

    if (!record) {
      throw new UnauthorizedException(ERROR_MESSAGES.NO_OTP_REQUESTED);
    }

    if (record.expiresAt < new Date()) {
      throw new UnauthorizedException(ERROR_MESSAGES.OTP_EXPIRED);
    }

    const expected = this.hash(phone, role, code);

    if (record.codeHash !== expected) {
      throw new UnauthorizedException(ERROR_MESSAGES.INVALID_OTP);
    }

    await this.prisma.otpCode.update({
      where: { id: record.id },
      data: { consumedAt: new Date() },
    });
  }

  private async checkRateLimit(phone: string, role: UserRole): Promise<void> {
    const lockoutThreshold = new Date(
      Date.now() - OTP_LOCKOUT_MINUTES * 60 * 1000,
    );

    const lockedRecord = await this.prisma.otpCode.findFirst({
      where: {
        phone,
        role,
        lockedAt: { not: null, gte: lockoutThreshold },
      },
      orderBy: { lockedAt: 'desc' },
    });

    if (lockedRecord && lockedRecord.lockedAt) {
      const remainingTime = this.getRemainingLockoutTime(lockedRecord.lockedAt);
      throw new BadRequestException(ERROR_MESSAGES.LOCKED_OUT(remainingTime));
    }
  }

  private async upsertOtpRecord(
    existing: { id: string } | null,
    phone: string,
    role: UserRole,
    codeHash: string,
    expiresAt: Date,
    attempts: number,
  ): Promise<void> {
    if (existing) {
      await this.prisma.otpCode.update({
        where: { id: existing.id },
        data: { codeHash, expiresAt, attempts },
      });
    } else {
      await this.prisma.otpCode.create({
        data: { phone, role, codeHash, expiresAt, attempts },
      });
    }
  }

  private async lockOutUser(
    existing: { id: string } | null,
    phone: string,
    role: UserRole,
    now: Date,
  ): Promise<void> {
    if (existing) {
      await this.prisma.otpCode.update({
        where: { id: existing.id },
        data: { lockedAt: now, attempts: 0 },
      });
    } else {
      await this.prisma.otpCode.create({
        data: {
          phone,
          role,
          attempts: OTP_MAX_ATTEMPTS + 1,
          lockedAt: now,
          codeHash: '',
          expiresAt: now,
        },
      });
    }
  }

  private getRemainingLockoutTime(lockedAt: Date): string {
    const unlockTime = new Date(
      lockedAt.getTime() + OTP_LOCKOUT_MINUTES * 60 * 1000,
    );
    const remainingMs = unlockTime.getTime() - Date.now();
    const remainingMinutes = Math.ceil(remainingMs / 60000);

    if (remainingMinutes > 1) {
      return `${remainingMinutes} minutes`;
    } else if (remainingMinutes === 1) {
      return '1 minute';
    } else {
      const remainingSeconds = Math.ceil(remainingMs / 1000);
      return `${remainingSeconds} seconds`;
    }
  }

  private hash(phone: string, role: UserRole, code: string): string {
    return createHmac('sha256', this.secret)
      .update(`${phone}:${role}:${code}`)
      .digest('hex');
  }
}
