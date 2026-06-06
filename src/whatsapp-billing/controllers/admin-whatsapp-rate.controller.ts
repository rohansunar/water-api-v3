import {
  Body,
  Controller,
  Get,
  Post,
  UseGuards,
  BadRequestException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CreateRateDto } from '../dto/create-rate.dto';
import { PrismaService } from '../../prisma/services/prisma.service';
import { Prisma } from '@prisma/client';

/**
 * Admin WhatsApp Rate Controller
 * Allows admins to manage WhatsApp message pricing
 *
 * Rate Management:
 * - Create new rates with effective dates
 * - View all active and historical rates
 * - Rates are immutable (create new versions, don't edit existing)
 */
@ApiTags('Admin WhatsApp Rates')
@ApiBearerAuth()
@Controller('admin/whatsapp-rates')
@UseGuards(JwtAuthGuard) // TODO: Add admin role check when AdminGuard is available
export class AdminWhatsAppRateController {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Get all WhatsApp rates (active and historical)
   * Returns rates ordered by kind and effective date
   *
   * GET /admin/whatsapp-rates
   */
  @Get()
  @ApiOperation({
    summary: 'Get all WhatsApp rates',
    description:
      'Returns all WhatsApp message rates (active and historical) ordered by kind and effective date',
  })
  async getAllRates() {
    const rates = await this.prisma.whatsAppRate.findMany({
      orderBy: [{ kind: 'asc' }, { effectiveFrom: 'desc' }],
    });

    return { rates };
  }

  /**
   * Create new WhatsApp message rate
   * Creates a new rate effective from now
   * Previous rates remain in database for historical reference
   *
   * POST /admin/whatsapp-rates
   * Body: { kind: "INVOICE", pricePerMsg: 2.50, isActive: true }
   */
  @Post()
  @ApiOperation({
    summary: 'Create new WhatsApp message rate',
    description:
      'Creates a new rate effective immediately. Previous rates remain for historical reference. Rates are immutable.',
  })
  async createRate(@Body() dto: CreateRateDto) {
    // Validate price is positive
    const price = new Prisma.Decimal(dto.pricePerMsg);
    if (price.lte(0)) {
      throw new BadRequestException('Price must be positive');
    }

    // Create new rate
    const rate = await this.prisma.whatsAppRate.create({
      data: {
        kind: dto.kind,
        pricePerMsg: price,
        isActive: dto.isActive ?? true,
        effectiveFrom: new Date(),
      },
    });

    return {
      message: 'Rate created successfully',
      rate,
    };
  }

  /**
   * Get current active rates summary
   * Shows the latest active rate for each message kind
   *
   * GET /admin/whatsapp-rates/active
   */
  @Get('active')
  @ApiOperation({
    summary: 'Get current active rates',
    description: 'Returns the most recent active rate for each message kind',
  })
  async getActiveRates() {
    const rates = await this.prisma.whatsAppRate.findMany({
      where: { isActive: true },
      orderBy: [{ kind: 'asc' }, { effectiveFrom: 'desc' }],
    });

    // Group by kind and take only most recent
    const rateMap = new Map();
    for (const rate of rates) {
      if (!rateMap.has(rate.kind)) {
        rateMap.set(rate.kind, rate);
      }
    }

    return {
      rates: Array.from(rateMap.values()),
    };
  }
}
