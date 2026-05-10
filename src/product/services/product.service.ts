import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/services/prisma.service';
import { CreateProductDto } from '../dto/create-product.dto';
import { UpdateProductDto } from '../dto/update-product.dto';
import { ProductImageStorageService } from './product-image-storage.service';

const MAX_PRODUCT_IMAGES = 5;

@Injectable()
export class ProductService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly productImageStorage: ProductImageStorageService,
  ) {}

  list(sellerId: string) {
    return this.prisma.product.findMany({
      where: { sellerId },
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
    });
  }

  async details(sellerId: string, id: string) {
    const product = await this.prisma.product.findFirst({
      where: { id, sellerId },
    });
    if (!product) throw new NotFoundException('Product not found');
    return product;
  }

  create(sellerId: string, dto: CreateProductDto) {
    return this.prisma.product.create({ data: { ...dto, sellerId } });
  }

  async update(sellerId: string, id: string, dto: UpdateProductDto) {
    await this.assertOwned(sellerId, id);
    return this.prisma.product.update({ where: { id }, data: dto });
  }

  async restoreActive(sellerId: string, id: string) {
    return this.prisma.$transaction(async (tx) => {
      const product = await tx.product.findFirst({
        where: { id, sellerId },
        select: { id: true, isActive: true },
      });
      if (!product) throw new NotFoundException('Product not found');

      return tx.product.update({
        where: { id: product.id },
        data: { isActive: !product.isActive },
      });
    });
  }

  async deactivate(sellerId: string, id: string) {
    await this.assertOwned(sellerId, id);
    return this.prisma.product.update({
      where: { id },
      data: { isActive: false },
    });
  }

  async uploadImages(
    sellerId: string,
    productId: string,
    files: Express.Multer.File[],
  ) {
    console.log("ProductID",productId)
    const product = await this.prisma.product.findFirst({
      where: { id: productId, sellerId },
      select: { id: true, images: true },
    });
    if (!product) throw new NotFoundException('Product not found');

    const existingImagePaths = this.asImagePaths(product.images);
    if (existingImagePaths.length + files.length > MAX_PRODUCT_IMAGES) {
      // Per-product cap, not just per-request.
      throw new BadRequestException(
        `Maximum ${MAX_PRODUCT_IMAGES} images are allowed per product`,
      );
    }

    const uploaded = await this.productImageStorage.uploadProductImages({
      sellerId,
      productId,
      files,
    });

    await this.prisma.product.update({
      where: { id: productId },
      data: {
        images: [...existingImagePaths, ...uploaded.map((img) => img.publicUrl)],
      },
    });

    return uploaded;
  }

  async deleteImage(sellerId: string, productId: string, path: string) {
    const product = await this.prisma.product.findFirst({
      where: { id: productId, sellerId },
      select: { id: true, images: true },
    });
    if (!product) throw new NotFoundException('Product not found');

    const existingImagePaths = this.asImagePaths(product.images);
    if (!existingImagePaths.includes(path)) {
      throw new NotFoundException('Image not found');
    }

    await this.productImageStorage.deleteProductImage(path);

    const nextImages = existingImagePaths.filter((p) => p !== path);
    return this.prisma.product.update({
      where: { id: productId },
      data: { images: nextImages },
    });
  }

  private async assertOwned(sellerId: string, id: string) {
    const product = await this.prisma.product.findFirst({
      where: { id, sellerId },
    });
    if (!product) throw new NotFoundException('Product not found');
  }

  private asImagePaths(images: unknown): string[] {
    if (!Array.isArray(images)) return [];

    // Be tolerant: images should be `string[]` in the DB, but we may see
    // legacy objects during a transition/migration.
    const out: string[] = [];
    for (const item of images) {
      if (typeof item === 'string') {
        out.push(item);
        continue;
      }
      if (!item || typeof item !== 'object') continue;

      const path = (item as any).path;
      if (typeof path !== 'string' || !path) continue;

      out.push(path);
    }
    return out;
  }
}
