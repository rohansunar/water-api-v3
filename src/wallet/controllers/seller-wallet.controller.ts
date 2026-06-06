import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { WalletService } from '../services/wallet.service';
import { RazorpayService } from '../../razorpay/services/razorpay.service';
import { TransactionQueryDto } from '../dto/transaction-query.dto';
import { CreateRazorpayOrderDto } from '../../razorpay/dto/create-order.dto';
import { VerifyRazorpayPaymentDto } from '../../razorpay/dto/verify-payment.dto';

@ApiTags('Seller Wallet')
@ApiBearerAuth()
@Controller('seller/wallet')
@UseGuards(JwtAuthGuard)
export class SellerWalletController {
  constructor(
    private readonly walletService: WalletService,
    private readonly razorpayService: RazorpayService,
  ) {}

  @Get('balance')
  @ApiOperation({
    summary: 'Get current wallet balance',
    description:
      'Returns the current prepaid balance available in seller wallet. Balance is in INR with 2 decimal precision.',
  })
  getBalance(@CurrentUser('sub') sellerId: string) {
    return this.walletService.getBalanceForResponse(sellerId);
  }

  @Get('transactions')
  @ApiOperation({
    summary: 'Get wallet transaction history',
    description:
      'Returns paginated list of wallet transactions with optional filters for type and date range. Ordered by most recent first.',
  })
  getTransactions(
    @CurrentUser('sub') sellerId: string,
    @Query() query: TransactionQueryDto,
  ) {
    return this.walletService.getTransactionHistoryForResponse(sellerId, query);
  }

  @Post('top-up/initiate')
  @ApiOperation({
    summary: 'Initiate wallet top-up via Razorpay',
    description:
      'Creates a Razorpay order for the specified amount and returns order details needed to open the Razorpay checkout.',
  })
  async initiateTopUp(
    @CurrentUser('sub') sellerId: string,
    @Body() dto: CreateRazorpayOrderDto,
  ) {
    const order = await this.razorpayService.createOrder({
      amount: dto.amount,
      receipt: `TOP_${Date.now()}`,
      notes: { sellerId },
    });

    return {
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
    };
  }

  @Post('top-up/verify')
  @ApiOperation({
    summary: 'Verify Razorpay payment and credit wallet',
    description:
      'Verifies the Razorpay payment signature. On success, credits the wallet and returns the updated balance.',
  })
  verifyTopUp(
    @CurrentUser('sub') sellerId: string,
    @Body() dto: VerifyRazorpayPaymentDto,
  ) {
    return this.walletService.verifyAndTopUp(sellerId, dto);
  }
}
