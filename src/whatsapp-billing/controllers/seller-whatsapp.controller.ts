import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { WhatsAppBillingService } from '../services/whatsapp-billing.service';
import { MessageQueryDto } from '../dto/message-query.dto';
import { CostSummaryQueryDto } from '../dto/cost-summary-query.dto';

/**
 * Seller WhatsApp Controller
 * Provides read-only endpoints for sellers to view:
 * - Current wallet balance status
 * - WhatsApp message history
 * - Cost summary and pricing
 *
 * All write operations (sending messages) happen through
 * delivery/sale/invoice modules that integrate with WhatsAppBillingService
 */
@ApiTags('Seller WhatsApp')
@ApiBearerAuth()
@Controller('seller/whatsapp')
@UseGuards(JwtAuthGuard)
export class SellerWhatsAppController {
  constructor(
    private readonly whatsappBillingService: WhatsAppBillingService,
  ) {}

  /**
   * Get wallet balance and message sending status
   * Shows available balance, estimated messages remaining, and warnings
   *
   * GET /seller/whatsapp/balance-status
   */
  @Get('balance-status')
  @ApiOperation({
    summary: 'Get wallet balance and message sending status',
    description:
      'Returns current balance, estimated messages remaining, and low balance warnings',
  })
  async getBalanceStatus(@CurrentUser('sub') sellerId: string) {
    return this.whatsappBillingService.checkBalanceAndWarn(sellerId);
  }

  /**
   * Get WhatsApp message history with filters
   * Supports filtering by kind, status, date range, and pagination
   *
   * GET /seller/whatsapp/messages?kind=INVOICE&page=1&limit=20
   */
  @Get('messages')
  @ApiOperation({
    summary: 'Get WhatsApp message history',
    description:
      'Returns paginated message history with optional filters for kind, status, and date range',
  })
  async getMessages(
    @CurrentUser('sub') sellerId: string,
    @Query() query: MessageQueryDto,
  ) {
    return this.whatsappBillingService.getMessageLogs(sellerId, query);
  }

  /**
   * Get cost summary with breakdown by message type
   * Shows total spending and per-kind breakdown
   *
   * GET /seller/whatsapp/costs?startDate=2026-01-01&endDate=2026-01-31
   */
  @Get('costs')
  @ApiOperation({
    summary: 'Get cost summary',
    description:
      'Returns total costs and breakdown by message kind for specified date range',
  })
  async getCostSummary(
    @CurrentUser('sub') sellerId: string,
    @Query() query: CostSummaryQueryDto,
  ) {
    return this.whatsappBillingService.getCostSummary(
      sellerId,
      query.startDate,
      query.endDate,
    );
  }

  /**
   * Get current active WhatsApp message rates
   * Shows pricing for all message kinds
   *
   * GET /seller/whatsapp/rates
   */
  @Get('rates')
  @ApiOperation({
    summary: 'Get current WhatsApp message rates',
    description: 'Returns active pricing for all message kinds',
  })
  async getRates() {
    return this.whatsappBillingService.getActiveRates();
  }
}
