import {
  Body,
  Controller,
  Get,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CreateRateDto } from '../dto/create-rate.dto';
import { AdminWhatsAppRateService } from '../services/admin-whatsapp-rate.service';

@ApiTags('Admin WhatsApp Rates')
@ApiBearerAuth()
@Controller('admin/whatsapp-rates')
@UseGuards(JwtAuthGuard)
export class AdminWhatsAppRateController {
  constructor(
    private readonly adminWhatsAppRateService: AdminWhatsAppRateService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Get all WhatsApp rates',
    description:
      'Returns all WhatsApp message rates (active and historical) ordered by kind and effective date',
  })
  getAllRates() {
    return this.adminWhatsAppRateService.listAll();
  }

  @Post()
  @ApiOperation({
    summary: 'Create new WhatsApp message rate',
    description:
      'Creates a new rate effective immediately. Previous rates remain for historical reference. Rates are immutable.',
  })
  createRate(@Body() dto: CreateRateDto) {
    return this.adminWhatsAppRateService.createRate(dto);
  }

  @Get('active')
  @ApiOperation({
    summary: 'Get current active rates',
    description: 'Returns the most recent active rate for each message kind',
  })
  getActiveRates() {
    return this.adminWhatsAppRateService.getActiveRates();
  }
}
