import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UserRole } from '@prisma/client';
import { OtpService } from '../../otp/services/otp.service';
import { PrismaService } from '../../prisma/services/prisma.service';
import { JwtPayload } from '../../auth/auth.types';
import { ensureEmptyJarProduct } from '../../product/jar-product.util';
import { UpdateSellerProfileDto } from '../dto/update-profile.dto';

@Injectable()
export class SellerService {
  // Token expiration time in seconds (10 hours)
  private readonly VENDOR_JWT_EXPIRES_IN = 36000;

  constructor(
    private readonly prisma: PrismaService,
    private readonly otp: OtpService,
    private readonly jwt: JwtService,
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

    const seller = await this.prisma.seller.upsert({
      where: { phone },
      update: { lastLogin: new Date() },
      create: { phone, lastLogin: new Date() },
    });

    if (!seller.isActive) throw new UnauthorizedException('Seller is inactive');

    // Every seller has exactly one system-managed "Empty Jar" product used to
    // bill delivery non-returned jars. Idempotent — creates it only if missing.
    await ensureEmptyJarProduct(this.prisma, seller.id);

    const payload: JwtPayload = { sub: seller.id, role: UserRole.SELLER };
    const token = await this.jwt.signAsync(payload);

    return {
      token,
      data: this.toProfile(seller),
      role: UserRole.SELLER,
      expiresIn: this.VENDOR_JWT_EXPIRES_IN,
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
    const data = {
      ...dto,
      expiryDate: dto.expiryDate ? new Date(dto.expiryDate) : undefined,
    };
    const seller = await this.prisma.seller.update({
      where: { id: sellerId },
      data,
    });
    return this.toProfile(seller);
  }

  private toProfile(seller: {
    id: string;
    phone: string;
    email: string | null;
    businessName: string | null;
    ownerName: string | null;
    gstNumber: string | null;
    tradeLicense: string | null;
    fssaiNumber: string | null;
    address: string | null;
    state: string | null;
    pincode: string | null;
    country: string | null;
    planType: string;
    expiryDate: Date | null;
    isActive: boolean;
    lastLogin: Date | null;
  }) {
    return {
      id: seller.id,
      phone: seller.phone,
      email: seller.email,
      businessName: seller.businessName,
      ownerName: seller.ownerName,
      gstNumber: seller.gstNumber,
      tradeLicense: seller.tradeLicense,
      fssaiNumber: seller.fssaiNumber,
      address: seller.address,
      state: seller.state,
      pincode: seller.pincode,
      country: seller.country,
      planType: seller.planType,
      expiryDate: seller.expiryDate,
      isActive: seller.isActive,
      lastLogin: seller.lastLogin,
    };
  }
}
