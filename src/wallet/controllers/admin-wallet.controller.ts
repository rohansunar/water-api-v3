import {
  Body,
  Controller,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { AdjustWalletDto } from '../dto/adjust.dto';
import { TopUpWalletDto } from '../dto/top-up.dto';
import { WalletService } from '../services/wallet.service';

@ApiTags('Admin Wallet')
@ApiBearerAuth()
@Controller('admin/sellers/:sellerId/wallet')
@UseGuards(JwtAuthGuard)
export class AdminWalletController {
  constructor(private readonly walletService: WalletService) {}

  @Post('top-up')
  @ApiOperation({
    summary: 'Top up seller wallet',
    description:
      'Adds funds to seller wallet after manual payment verification. Requires payment reference for audit trail.',
  })
  topUp(
    @Param('sellerId') sellerId: string,
    @Body() dto: TopUpWalletDto,
    @CurrentUser('sub') adminId: string,
  ) {
    return this.walletService.adminTopUp(
      sellerId,
      dto.amount,
      dto.reference,
      dto.note,
      adminId,
    );
  }

  @Post('adjust')
  @ApiOperation({
    summary: 'Adjust seller wallet balance',
    description:
      'Manually adjust wallet balance up or down. Requires mandatory reason and reference for audit compliance.',
  })
  adjust(
    @Param('sellerId') sellerId: string,
    @Body() dto: AdjustWalletDto,
    @CurrentUser('sub') adminId: string,
  ) {
    return this.walletService.adminAdjust(
      sellerId,
      dto.amount,
      dto.reason,
      dto.reference,
      adminId,
    );
  }
}
