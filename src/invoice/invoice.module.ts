import { Module } from '@nestjs/common';
import { InvoiceController } from './controllers/invoice.controller';
import { InvoiceService } from './services/invoice.service';
import { InvoiceStorageService } from './services/invoice-storage.service';
import { InvoicePdfService } from './services/invoice-pdf.service';
import { WhatsAppModule } from '../whatsapp/whatsapp.module';

@Module({
  imports: [WhatsAppModule],
  controllers: [InvoiceController],
  providers: [
    InvoiceService,
    InvoiceStorageService,
    InvoicePdfService,
  ],
})
export class InvoiceModule {}
