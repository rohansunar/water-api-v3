import { Body, Controller, Get, Put } from '@nestjs/common';
import { ADMIN_ROLE } from '../../auth/auth.types';
import { Roles } from '../../auth/decorators/roles.decorator';
import { UpdatePlatformFeeDto } from '../dto/update-platform-fee.dto';
import { PlatformFeeService } from '../services/platform-fee.service';

@Controller('admin/platform-fee')
@Roles(ADMIN_ROLE)
export class AdminPlatformFeeController {
  constructor(private readonly platformFee: PlatformFeeService) {}

  @Get()
  current() {
    return this.platformFee.getCurrent();
  }

  @Put()
  update(@Body() dto: UpdatePlatformFeeDto) {
    return this.platformFee.upsertActive(dto);
  }
}
