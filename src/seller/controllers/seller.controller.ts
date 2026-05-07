import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { IsPublic } from '../../auth/decorators/public.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import type { JwtPayload } from '../../auth/auth.types';
import { RequestOtpDto } from '../dto/request-otp.dto';
import { UpdateSellerProfileDto } from '../dto/update-profile.dto';
import { VerifyOtpDto } from '../dto/verify-otp.dto';
import { SellerService } from '../services/seller.service';

@Controller('seller')
@Roles(UserRole.SELLER)
export class SellerController {
  constructor(private readonly sellers: SellerService) {}

  @Post('auth/request-otp')
  @IsPublic()
  @HttpCode(HttpStatus.OK)
  requestOtp(@Body() dto: RequestOtpDto) {
    return this.sellers.requestOtp(dto.phone);
  }

  @Post('auth/verify-otp')
  @IsPublic()
  @HttpCode(HttpStatus.OK)
  verifyOtp(@Body() dto: VerifyOtpDto) {
    return this.sellers.verifyOtp(dto.phone, dto.code);
  }

  @Get('me')
  me(@CurrentUser() user: JwtPayload) {
    return this.sellers.getMe(user.sub);
  }

  @Patch('me')
  updateProfile(
    @CurrentUser() user: JwtPayload,
    @Body() dto: UpdateSellerProfileDto,
  ) {
    return this.sellers.updateProfile(user.sub, dto);
  }
}
