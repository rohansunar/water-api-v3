import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { ADMIN_ROLE } from '../../auth/auth.types';
import type { JwtPayload } from '../../auth/auth.types';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { IsPublic } from '../../auth/decorators/public.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import { AdminService } from '../services/admin.service';
import { AdminLoginDto } from '../dto/admin-login.dto';

@Controller('admin')
@Roles(ADMIN_ROLE)
export class AdminController {
  constructor(private readonly admins: AdminService) {}

  @Post('auth/login')
  @IsPublic()
  @HttpCode(HttpStatus.OK)
  login(@Body() dto: AdminLoginDto) {
    return this.admins.login(dto);
  }

  @Get('me')
  me(@CurrentUser() user: JwtPayload) {
    return this.admins.getMe(user.sub);
  }
}
