import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/services/prisma.service';
import { CreateProductDto } from '../dto/create-product.dto';
import { UpdateProductDto } from '../dto/update-product.dto';
import { EMPTY_JAR_PRODUCT_NAME, isReservedJarName } from '../jar-product.util';
import { ProductImageStorageService } from './product-image-storage.service';

const MAX_PRODUCT_IMAGES = 5;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png']);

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

  async create(sellerId: string, dto: CreateProductDto) {
    if (isReservedJarName(dto.name)) {
      throw new BadRequestException(
        `"${EMPTY_JAR_PRODUCT_NAME}" is a reserved product name`,
      );
    }
    return this.prisma.product.create({ data: { ...dto, sellerId } });
  }

  async update(sellerId: string, id: string, dto: UpdateProductDto) {
    const product = await this.assertOwned(sellerId, id);

    if (product.isJarProduct) {
      // System-managed product: only `price` may be changed.
      const touchesLockedField =
        dto.name !== undefined ||
        dto.description !== undefined ||
        dto.isActive !== undefined;
      if (touchesLockedField) {
        throw new BadRequestException(
          'The Empty Jar product is system-managed; only its price can be changed',
        );
      }
    } else if (dto.name !== undefined && isReservedJarName(dto.name)) {
      throw new BadRequestException(
        `"${EMPTY_JAR_PRODUCT_NAME}" is a reserved product name`,
      );
    }

    return this.prisma.product.update({ where: { id }, data: dto });
  }

  async restoreActive(sellerId: string, id: string) {
    return this.prisma.$transaction(async (tx) => {
      const product = await tx.product.findFirst({
        where: { id, sellerId },
        select: { id: true, isActive: true, isJarProduct: true },
      });
      if (!product) throw new NotFoundException('Product not found');
      if (product.isJarProduct) {
        throw new BadRequestException(
          'The Empty Jar product is system-managed and cannot be deactivated',
        );
      }

      return tx.product.update({
        where: { id: product.id },
        data: { isActive: !product.isActive },
      });
    });
  }

  async deactivate(sellerId: string, id: string) {
    const product = await this.assertOwned(sellerId, id);
    if (product.isJarProduct) {
      throw new BadRequestException(
        'The Empty Jar product is system-managed and cannot be deleted',
      );
    }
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
    const product = await this.prisma.product.findFirst({
      where: { id: productId, sellerId },
      select: { id: true, images: true, isJarProduct: true },
    });
    if (!product) throw new NotFoundException('Product not found');

    if (!files?.length) {
      throw new BadRequestException(
        'At least 1 image is required (field name: "files")',
      );
    }
    if (files.length > MAX_PRODUCT_IMAGES) {
      throw new BadRequestException(
        `Maximum ${MAX_PRODUCT_IMAGES} images are allowed`,
      );
    }
    for (const file of files) {
      if (!ALLOWED_IMAGE_MIME_TYPES.has(file.mimetype)) {
        throw new BadRequestException('Only JPG/PNG images are allowed');
      }
      if (file.size > MAX_IMAGE_BYTES) {
        throw new BadRequestException('Each image must be <= 10MB');
      }
    }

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
        images: [
          ...existingImagePaths,
          ...uploaded.map((img) => img.publicUrl),
        ],
      },
    });

    return uploaded;
  }

  async deleteImage(sellerId: string, productId: string, path: string) {
    const product = await this.prisma.product.findFirst({
      where: { id: productId, sellerId },
      select: { id: true, images: true, isJarProduct: true },
    });
    if (!product) throw new NotFoundException('Product not found');
    if (product.isJarProduct) {
      throw new BadRequestException(
        'The Empty Jar product is system-managed; images cannot be changed',
      );
    }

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
    return product;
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

      const path = item.path;
      if (typeof path !== 'string' || !path) continue;

      out.push(path);
    }
    return out;
  }
}
