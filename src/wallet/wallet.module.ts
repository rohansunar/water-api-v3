import { Module } from '@nestjs/common';
import { WalletService } from './services/wallet.service';
import { SellerWalletController } from './controllers/seller-wallet.controller';
import { AdminWalletController } from './controllers/admin-wallet.controller';

/**
 * Wallet Module
 * Manages seller wallet operations for prepaid billing system
 *
 * Features:
 * - Atomic wallet transactions with race-condition safety
 * - Complete audit trail via WalletTransaction records
 * - Seller read-only access to balance and transaction history
 * - Admin top-up and adjustment capabilities
 * - Support for WhatsApp billing and subscription deductions
 *
 * Security:
 * - JWT authentication required for all endpoints
 * - Sellers can only view their own wallet data
 * - Admin-only write operations
 * - Mandatory audit trails for all modifications
 */
@Module({
  controllers: [SellerWalletController, AdminWalletController],
  providers: [WalletService],
  exports: [WalletService], // Export for use in WhatsApp billing and subscription modules
})
export class WalletModule {}
