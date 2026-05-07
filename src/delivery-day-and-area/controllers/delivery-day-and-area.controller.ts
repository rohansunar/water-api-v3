import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import type { JwtPayload } from '../../auth/auth.types';
import { DeliveryDayAndAreaService } from '../services/delivery-day-and-area.service';
import { CreateDeliveryDayAndAreaDto } from '../dto/create-delivery-day-and-area.dto';
import { UpdateDeliveryDayAndAreaDto } from '../dto/update-delivery-day-and-area.dto';

@Controller('seller/delivery-days-and-areas')
@Roles(UserRole.SELLER)
export class DeliveryDayAndAreaController {
  constructor(private readonly service: DeliveryDayAndAreaService) {}

  @Get()
  list(@CurrentUser() user: JwtPayload) {
    return this.service.list(user.sub);
  }

  @Post()
  create(
    @CurrentUser() user: JwtPayload,
    @Body() dto: CreateDeliveryDayAndAreaDto,
  ) {
    return this.service.create(user.sub, dto);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDeliveryDayAndAreaDto,
  ) {
    return this.service.update(user.sub, id, dto);
  }

  @Delete(':id')
  softDelete(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.softDelete(user.sub, id);
  }
}
