import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'crypto';

type UploadProductImagesInput = {
  sellerId: string;
  productId: string;
  files: Express.Multer.File[];
};

type UploadedProductImage = {
  path: string;
  publicUrl: string;
};

@Injectable()
export class ProductImageStorageService {
  getPublicUrl(path: string) {
    const { supabase, bucket } = this.getSupabase();
    const { data } = supabase.storage.from(bucket).getPublicUrl(path);
    return data.publicUrl;
  }

  async uploadProductImages(
    input: UploadProductImagesInput,
  ): Promise<UploadedProductImage[]> {
    const { supabase, bucket } = this.getSupabase();

    const uploaded: UploadedProductImage[] = [];
    for (const file of input.files) {
      const ext = this.extFromMimeType(file.mimetype);
      const path = `seller/${input.sellerId}/products/${input.productId}/${randomUUID()}.${ext}`;

      const { error } = await supabase.storage.from(bucket).upload(
        path,
        file.buffer,
        {
          contentType: file.mimetype,
          upsert: false,
        },
      );
      if (error) {
        throw new InternalServerErrorException(
          `Failed to upload image: ${error.message}`,
        );
      }

      const { data } = supabase.storage.from(bucket).getPublicUrl(path);
      uploaded.push({ path, publicUrl: data.publicUrl });
    }

    return uploaded;
  }

  async deleteProductImage(path: string): Promise<void> {
    const { supabase, bucket } = this.getSupabase();

    const { error } = await supabase.storage.from(bucket).remove([path]);
    if (error) {
      throw new InternalServerErrorException(
        `Failed to delete image: ${error.message}`,
      );
    }
  }

  private getSupabase() {
    const supabaseUrl = process.env.SUPABASE_URL;
    const supabaseKey = process.env.SUPABASE_ANON_KEY;
    const bucket =
      process.env.SUPABASE_PRODUCT_IMAGES_BUCKET ??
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

  private extFromMimeType(mimeType: string) {
    switch (mimeType) {
      case 'image/jpeg':
        return 'jpg';
      case 'image/png':
        return 'png';
      default:
        // Controller already validates, but keep a safe default.
        return 'bin';
    }
  }
}
