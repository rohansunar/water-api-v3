import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../prisma/services/prisma.service';
import { ADMIN_ROLE, JwtPayload } from '../../auth/auth.types';
import { AdminLoginDto } from '../dto/admin-login.dto';
import { verifyPassword } from '../admin-password.util';

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async login(dto: AdminLoginDto) {
    const admin = await this.prisma.admin.findUnique({
      where: { username: dto.username },
    });
    if (!admin || !admin.isActive) {
      throw new UnauthorizedException('Invalid credentials');
    }
    if (!verifyPassword(dto.password, admin.passwordHash)) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const updated = await this.prisma.admin.update({
      where: { id: admin.id },
      data: { lastLogin: new Date() },
    });

    const payload: JwtPayload = { sub: admin.id, role: ADMIN_ROLE };
    const accessToken = await this.jwt.signAsync(payload);

    return {
      accessToken,
      admin: this.toProfile(updated),
    };
  }

  async getMe(adminId: string) {
    const admin = await this.prisma.admin.findUnique({
      where: { id: adminId },
    });
    if (!admin) throw new NotFoundException('Admin not found');
    return this.toProfile(admin);
  }

  private toProfile(admin: {
    id: string;
    username: string;
    name: string | null;
    isActive: boolean;
    lastLogin: Date | null;
  }) {
    return {
      id: admin.id,
      username: admin.username,
      name: admin.name,
      isActive: admin.isActive,
      lastLogin: admin.lastLogin,
    };
  }
}
