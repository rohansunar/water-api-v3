import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { createClient } from '@supabase/supabase-js';

@Injectable()
export class InvoiceStorageService {
  getPublicUrl(path: string): string {
    const { supabase, bucket } = this.getSupabase();
    const { data } = supabase.storage.from(bucket).getPublicUrl(path);
    return data.publicUrl;
  }

  async downloadPdfBuffer(pathOrUrl: string): Promise<Buffer> {
    const url = /^https?:\/\//i.test(pathOrUrl)
      ? pathOrUrl
      : this.getPublicUrl(pathOrUrl);
    const response = await fetch(url);
    if (!response.ok) {
      throw new NotFoundException('Invoice PDF file not found in storage');
    }
    return Buffer.from(await response.arrayBuffer());
  }

  async uploadInvoicePdf(
    sellerId: string,
    invoiceId: string,
    pdfBuffer: Buffer,
  ): Promise<string> {
    const { supabase, bucket } = this.getSupabase();
    const path = `seller/${sellerId}/invoices/${invoiceId}.pdf`;

    const { error } = await supabase.storage
      .from(bucket)
      .upload(path, pdfBuffer, {
        contentType: 'application/pdf',
        upsert: true,
      });

    if (error) {
      throw new InternalServerErrorException(
        `Failed to upload invoice PDF: ${error.message}`,
      );
    }

    return this.getPublicUrl(path);
  }

  private getSupabase() {
    const supabaseUrl = process.env.SUPABASE_URL;
    const supabaseKey = process.env.SUPABASE_ANON_KEY;
    const bucket =
      process.env.SUPABASE_INVOICE_BUCKET ??
      process.env.SUPABASE_STORAGE_BUCKET;

    if (!supabaseUrl || !supabaseKey || !bucket) {
      throw new InternalServerErrorException(
        'Supabase storage is not configured',
      );
    }

    const supabase = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    return { supabase, bucket };
  }
}
