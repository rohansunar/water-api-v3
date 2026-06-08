import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { JwtService } from '@nestjs/jwt';
import { UserRole } from '@prisma/client';
import { randomBytes } from 'crypto';
import { OtpService } from '../../otp/services/otp.service';
import { PrismaService } from '../../prisma/services/prisma.service';
import { JwtPayload } from '../../auth/auth.types';
import { ensureEmptyJarProduct } from '../../product/jar-product.util';
import { UpdateSellerProfileDto } from '../dto/update-profile.dto';
import { SubscriptionService } from '../../subscription/services/subscription.service';
import { WalletService } from '../../wallet/services/wallet.service';

function generateSellerCode(): string {
  const id = randomBytes(4).toString('hex').toUpperCase().slice(0, 6);
  return `SLR-${id}`;
}

function hasEmailConstraint(
  err: Prisma.PrismaClientKnownRequestError,
): boolean {
  const target = err.meta?.target;
  if (Array.isArray(target) && target.includes('email')) return true;

  const constraintFields = (
    err.meta as {
      driverAdapterError?: {
        cause?: {
          constraint?: { fields?: string[] };
        };
      };
    }
  )?.driverAdapterError?.cause?.constraint?.fields;
  if (
    Array.isArray(constraintFields) &&
    constraintFields.some((f) => f.includes('email'))
  ) {
    return true;
  }

  return false;
}

@Injectable()
export class SellerService {
  private readonly VENDOR_JWT_EXPIRES_IN = 36000;

  constructor(
    private readonly prisma: PrismaService,
    private readonly otp: OtpService,
    private readonly jwt: JwtService,
    private readonly subscriptionService: SubscriptionService,
    private readonly walletService: WalletService,
  ) {}

  async requestOtp(phone: string) {
    const seller = await this.prisma.seller.findUnique({ where: { phone } });
    if (seller && !seller.isActive)
      throw new UnauthorizedException('Seller is inactive');
    await this.otp.issue(phone, UserRole.SELLER);
    return { message: 'OTP sent', phone };
  }

  async verifyOtp(phone: string, code: string) {
    await this.otp.verify(phone, UserRole.SELLER, code);

    const existing = await this.prisma.seller.findUnique({
      where: { phone },
      select: { id: true, sellerCode: true, isActive: true },
    });

    const sellerCode = existing?.sellerCode ?? generateSellerCode();

    const seller = await this.prisma.seller.upsert({
      where: { phone },
      update: { lastLogin: new Date(), sellerCode },
      create: { phone, lastLogin: new Date(), sellerCode },
    });

    if (!seller.isActive) throw new UnauthorizedException('Seller is inactive');

    await ensureEmptyJarProduct(this.prisma, seller.id);
    await this.subscriptionService.ensureTrialSubscription(seller.id);
    await this.walletService.ensureWalletExists(seller.id);

    const payload: JwtPayload = { sub: seller.id, role: UserRole.SELLER };
    const token = await this.jwt.signAsync(payload);

    const profile = this.toProfile(seller);

    return {
      token,
      data: profile,
      role: UserRole.SELLER,
      expiresIn: this.VENDOR_JWT_EXPIRES_IN,
      onboarding: {
        step: seller.onboardingStep,
        hasCompletedOnboarding: seller.hasCompletedOnboarding,
      },
    };
  }

  async getMe(sellerId: string) {
    const seller = await this.prisma.seller.findUnique({
      where: { id: sellerId },
    });
    if (!seller) throw new NotFoundException('Seller not found');
    return this.toProfile(seller);
  }

  async updateProfile(sellerId: string, dto: UpdateSellerProfileDto) {
    if (
      dto.email !== undefined &&
      dto.email !== null &&
      dto.email.trim() === ''
    ) {
      throw new BadRequestException('Email cannot be empty');
    }
    try {
      const seller = await this.prisma.seller.update({
        where: { id: sellerId },
        data: dto,
      });
      return this.toProfile(seller);
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002' &&
        hasEmailConstraint(err)
      ) {
        throw new ConflictException(
          'Email already exist in our system and used by another seller',
        );
      }
      throw err;
    }
  }

  private toProfile(seller: {
    id: string;
    phone: string;
    email: string | null;
    sellerCode: string | null;
    businessName: string | null;
    ownerName: string | null;
    gstNumber: string | null;
    tradeLicense: string | null;
    fssaiNumber: string | null;
    address: string | null;
    state: string | null;
    pincode: string | null;
    country: string | null;
    isActive: boolean;
    lastLogin: Date | null;
    onboardingStep: string;
    hasCompletedOnboarding: boolean;
  }) {
    return {
      id: seller.id,
      phone: seller.phone,
      email: seller.email,
      sellerCode: seller.sellerCode,
      businessName: seller.businessName,
      ownerName: seller.ownerName,
      gstNumber: seller.gstNumber,
      tradeLicense: seller.tradeLicense,
      fssaiNumber: seller.fssaiNumber,
      address: seller.address,
      state: seller.state,
      pincode: seller.pincode,
      country: seller.country,
      isActive: seller.isActive,
      lastLogin: seller.lastLogin,
      onboardingStep: seller.onboardingStep,
      hasCompletedOnboarding: seller.hasCompletedOnboarding,
    };
  }
}
