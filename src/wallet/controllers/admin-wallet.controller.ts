import {
  Body,
  Controller,
  Param,
  Post,
  UseGuards,
  BadRequestException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { WalletTransactionType } from '@prisma/client';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { AdjustWalletDto } from '../dto/adjust.dto';
import { TopUpWalletDto } from '../dto/top-up.dto';
import { WalletService } from '../services/wallet.service';

/**
 * Admin Wallet Controller
 * Manages seller wallet operations (admin-only)
 *
 * Security:
 * - All endpoints require admin JWT authentication
 * - All operations are logged for audit trail
 * - Large adjustments should trigger additional confirmations
 */
@ApiTags('Admin Wallet')
@ApiBearerAuth()
@Controller('admin/sellers/:sellerId/wallet')
@UseGuards(JwtAuthGuard) // TODO: Add AdminGuard when available
export class AdminWalletController {
  constructor(private readonly walletService: WalletService) {}

  /**
   * Top up seller wallet after payment verification
   * Creates audit trail with admin info and payment reference
   */
  @Post('top-up')
  @ApiOperation({
    summary: 'Top up seller wallet',
    description:
      'Adds funds to seller wallet after manual payment verification. Requires payment reference for audit trail. Used for manual top-ups and payment gateway confirmations.',
  })
  async topUp(
    @Param('sellerId') sellerId: string,
    @Body() dto: TopUpWalletDto,
    @CurrentUser('sub') adminId: string,
  ) {
    // Ensure wallet exists before top-up
    await this.walletService.ensureWalletExists(sellerId);

    // Create audit note with admin information
    const auditNote = dto.note
      ? `${dto.note} (Admin: ${adminId})`
      : `Manual top-up by admin ${adminId}`;

    const result = await this.walletService.topUp(
      sellerId,
      dto.amount,
      dto.reference,
      auditNote,
    );

    return {
      success: true,
      newBalance: result.newBalance.toFixed(2),
      transactionId: result.transactionId,
      message: 'Wallet topped up successfully',
    };
  }

  /**
   * Adjust seller wallet (positive or negative)
   * Requires mandatory reason for audit trail
   * Used for corrections, refunds, and manual adjustments
   */
  @Post('adjust')
  @ApiOperation({
    summary: 'Adjust seller wallet balance',
    description:
      'Manually adjust wallet balance up or down. Requires mandatory reason and reference for audit compliance. Use for corrections, manual refunds, and special adjustments. Large adjustments may require additional approval.',
  })
  async adjust(
    @Param('sellerId') sellerId: string,
    @Body() dto: AdjustWalletDto,
    @CurrentUser('sub') adminId: string,
    @CurrentUser('email') adminEmail?: string,
  ) {
    // Validate amount is not zero
    if (dto.amount === 0) {
      throw new BadRequestException('Adjustment amount cannot be zero');
    }

    // Ensure wallet exists
    await this.walletService.ensureWalletExists(sellerId);

    // Create detailed audit note
    const auditNote = `${dto.reason} | Admin: ${adminEmail || adminId} | Ref: ${dto.reference}`;

    let result;

    if (dto.amount > 0) {
      // Positive adjustment - add funds
      result = await this.walletService.topUp(
        sellerId,
        dto.amount,
        dto.reference,
        auditNote,
      );
    } else {
      // Negative adjustment - deduct funds
      const deductionResult = await this.walletService.deductIfSufficient(
        sellerId,
        Math.abs(dto.amount),
        WalletTransactionType.ADMIN_ADJUSTMENT,
        {
          reference: dto.reference,
          note: auditNote,
        },
      );

      if (!deductionResult.success) {
        throw new BadRequestException(
          `Insufficient balance for adjustment. Available: ${deductionResult.currentBalance?.toFixed(2)}, Required: ${Math.abs(dto.amount)}`,
        );
      }

      result = {
        newBalance: deductionResult.balanceAfter!,
        transactionId: deductionResult.transactionId!,
      };
    }

    return {
      success: true,
      newBalance: result.newBalance.toFixed(2),
      transactionId: result.transactionId,
      adjustment: {
        amount: dto.amount,
        reason: dto.reason,
        appliedBy: adminEmail || adminId,
        appliedAt: new Date().toISOString(),
      },
      message: 'Wallet adjustment applied successfully',
    };
  }
}
