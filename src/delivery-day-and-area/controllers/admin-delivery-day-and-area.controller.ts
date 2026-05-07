import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ADMIN_ROLE } from '../../auth/auth.types';
import { Roles } from '../../auth/decorators/roles.decorator';
import { AdminDeliveryDayAndAreaService } from '../services/admin-delivery-day-and-area.service';
import { AdminCreateDeliveryDayAndAreaDto } from '../dto/admin-create-delivery-day-and-area.dto';
import { AdminListDeliveryDayAndAreaQueryDto } from '../dto/admin-list-delivery-day-and-area.dto';
import { AdminUpdateDeliveryDayAndAreaDto } from '../dto/admin-update-delivery-day-and-area.dto';

@Controller('admin/delivery-days-and-areas')
@Roles(ADMIN_ROLE)
export class AdminDeliveryDayAndAreaController {
  constructor(private readonly service: AdminDeliveryDayAndAreaService) {}

  @Get()
  list(@Query() query: AdminListDeliveryDayAndAreaQueryDto) {
    return this.service.list(query);
  }

  @Get(':id')
  getOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.getOne(id);
  }

  @Post()
  create(@Body() dto: AdminCreateDeliveryDayAndAreaDto) {
    return this.service.create(dto);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdminUpdateDeliveryDayAndAreaDto,
  ) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  softDelete(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.softDelete(id);
  }
}
