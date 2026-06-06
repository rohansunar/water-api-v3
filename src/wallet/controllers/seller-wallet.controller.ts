import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { WalletService } from '../services/wallet.service';
import { TransactionQueryDto } from '../dto/transaction-query.dto';

/**
 * Seller Wallet Controller
 * Provides read-only wallet access for sellers
 *
 * Security:
 * - All endpoints require seller JWT authentication
 * - Sellers can only access their own wallet data
 * - No write operations allowed (prevents self-credit abuse)
 */
@ApiTags('Seller Wallet')
@ApiBearerAuth()
@Controller('seller/wallet')
@UseGuards(JwtAuthGuard)
export class SellerWalletController {
  constructor(private readonly walletService: WalletService) {}

  /**
   * Get current wallet balance
   * Rate limited to 60 requests per minute per seller
   */
  @Get('balance')
  @ApiOperation({
    summary: 'Get current wallet balance',
    description:
      'Returns the current prepaid balance available in seller wallet. Balance is in INR with 2 decimal precision.',
  })
  async getBalance(@CurrentUser('sub') sellerId: string) {
    const balance = await this.walletService.getBalance(sellerId);

    return {
      balance: balance.toFixed(2),
      currency: 'INR',
      lastUpdated: new Date().toISOString(),
    };
  }

  /**
   * Get transaction history with pagination and filters
   * Supports filtering by transaction type and date range
   */
  @Get('transactions')
  @ApiOperation({
    summary: 'Get wallet transaction history',
    description:
      'Returns paginated list of wallet transactions with optional filters for type and date range. Ordered by most recent first.',
  })
  async getTransactions(
    @CurrentUser('sub') sellerId: string,
    @Query() query: TransactionQueryDto,
  ) {
    const filters = {
      type: query.type,
      startDate: query.startDate ? new Date(query.startDate) : undefined,
      endDate: query.endDate ? new Date(query.endDate) : undefined,
      page: query.page,
      limit: query.limit,
    };

    const result = await this.walletService.getTransactionHistory(
      sellerId,
      filters,
    );

    return {
      transactions: result.transactions.map((tx) => ({
        id: tx.id,
        type: tx.type,
        amount: tx.amount.toFixed(2),
        balanceBefore: tx.balanceBefore.toFixed(2),
        balanceAfter: tx.balanceAfter.toFixed(2),
        reference: tx.reference,
        note: tx.note,
        createdAt: tx.createdAt.toISOString(),
      })),
      pagination: result.pagination,
    };
  }
}
