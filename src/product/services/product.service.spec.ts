import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ProductService } from './product.service';
import type { PrismaService } from '../../prisma/services/prisma.service';
import type { ProductImageStorageService } from './product-image-storage.service';

describe('ProductService', () => {
  const makeSut = () => {
    const prisma = {
      product: {
        findFirst: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      $transaction: jest.fn(async (fn: any) => fn(prisma)),
    } as unknown as PrismaService;

    const productImageStorage = {
      uploadProductImages: jest.fn(),
      deleteProductImage: jest.fn(),
      getPublicUrl: jest.fn(),
    } as unknown as ProductImageStorageService;

    const sut = new ProductService(prisma, productImageStorage);
    return { sut, prisma, productImageStorage };
  };

  describe('uploadImages', () => {
    it('throws NotFoundException when product is not owned by seller', async () => {
      const { sut, prisma, productImageStorage } = makeSut();
      (prisma.product.findFirst as jest.Mock).mockResolvedValue(null);

      await expect(
        sut.uploadImages('seller-1', 'product-1', []),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(productImageStorage.uploadProductImages).not.toHaveBeenCalled();
    });

    it('throws when uploading would exceed 5 images for a product', async () => {
      const { sut, prisma, productImageStorage } = makeSut();
      (prisma.product.findFirst as jest.Mock).mockResolvedValue({
        id: 'p1',
        images: [
          { path: '1', publicUrl: 'u1' },
          { path: '2', publicUrl: 'u2' },
          { path: '3', publicUrl: 'u3' },
          { path: '4', publicUrl: 'u4' },
          { path: '5', publicUrl: 'u5' },
        ],
      });

      const files = [
        { mimetype: 'image/jpeg', buffer: Buffer.from('x') },
      ] as any;
      await expect(
        sut.uploadImages('seller-1', 'product-1', files),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(productImageStorage.uploadProductImages).not.toHaveBeenCalled();
      expect(prisma.product.update).not.toHaveBeenCalled();
    });

    it('uploads images via ProductImageStorageService when product is owned', async () => {
      const { sut, prisma, productImageStorage } = makeSut();
      (prisma.product.findFirst as jest.Mock).mockResolvedValue({
        id: 'p1',
        images: [],
      });
      (productImageStorage.uploadProductImages as jest.Mock).mockResolvedValue([
        { path: 'x', publicUrl: 'y' },
      ]);

      (prisma.product.update as jest.Mock).mockResolvedValue({ id: 'p1' });

      const files = [
        { mimetype: 'image/jpeg', buffer: Buffer.from('x') },
      ] as any;
      const res = await sut.uploadImages('seller-1', 'product-1', files);

      expect(productImageStorage.uploadProductImages).toHaveBeenCalledWith({
        sellerId: 'seller-1',
        productId: 'product-1',
        files,
      });
      expect(prisma.product.update).toHaveBeenCalledWith({
        where: { id: 'product-1' },
        data: { images: ['y'] },
      });
      expect(res).toEqual([{ path: 'x', publicUrl: 'y' }]);
    });
  });

  describe('deleteImage', () => {
    it('throws NotFoundException when product is not owned by seller', async () => {
      const { sut, prisma, productImageStorage } = makeSut();
      (prisma.product.findFirst as jest.Mock).mockResolvedValue(null);

      await expect(
        sut.deleteImage('seller-1', 'product-1', 'x'),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(productImageStorage.deleteProductImage).not.toHaveBeenCalled();
      expect(prisma.product.update).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when image path is not on product', async () => {
      const { sut, prisma, productImageStorage } = makeSut();
      (prisma.product.findFirst as jest.Mock).mockResolvedValue({
        id: 'p1',
        images: [
          { path: 'a', publicUrl: 'ua' },
          { path: 'b', publicUrl: 'ub' },
        ],
      });

      await expect(
        sut.deleteImage('seller-1', 'product-1', 'missing'),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(productImageStorage.deleteProductImage).not.toHaveBeenCalled();
      expect(prisma.product.update).not.toHaveBeenCalled();
    });

    it('deletes from storage then updates product images', async () => {
      const { sut, prisma, productImageStorage } = makeSut();
      (prisma.product.findFirst as jest.Mock).mockResolvedValue({
        id: 'p1',
        images: [
          { path: 'a', publicUrl: 'ua' },
          { path: 'b', publicUrl: 'ub' },
          { path: 'c', publicUrl: 'uc' },
        ],
      });
      (productImageStorage.deleteProductImage as jest.Mock).mockResolvedValue(
        undefined,
      );
      (prisma.product.update as jest.Mock).mockResolvedValue({
        id: 'p1',
        images: ['a', 'c'],
      });

      const res = await sut.deleteImage('seller-1', 'product-1', 'b');

      expect(productImageStorage.deleteProductImage).toHaveBeenCalledWith('b');
      expect(prisma.product.update).toHaveBeenCalledWith({
        where: { id: 'product-1' },
        data: {
          images: ['a', 'c'],
        },
      });
      expect(res).toEqual({
        id: 'p1',
        images: ['a', 'c'],
      });
    });
  });

  describe('Empty Jar product guards (Phase 0)', () => {
    describe('create', () => {
      it('rejects the reserved "Empty Jar" name (S10)', async () => {
        const { sut, prisma } = makeSut();
        await expect(
          sut.create('seller-1', { name: 'Empty Jar', price: 200 } as any),
        ).rejects.toBeInstanceOf(BadRequestException);
        expect(prisma.product.create).not.toHaveBeenCalled();
      });

      it('rejects case-/whitespace-variants of the reserved name (S10)', async () => {
        const { sut, prisma } = makeSut();
        for (const name of ['empty jar', '  EMPTY JAR  ', 'EmPtY jAr']) {
          await expect(
            sut.create('seller-1', { name, price: 200 } as any),
          ).rejects.toBeInstanceOf(BadRequestException);
        }
        expect(prisma.product.create).not.toHaveBeenCalled();
      });
    });

    describe('update', () => {
      it('on a jar product, allows only price; rejects other fields (S9)', async () => {
        const { sut, prisma } = makeSut();
        (prisma.product.findFirst as jest.Mock).mockResolvedValue({
          id: 'jar-1',
          sellerId: 'seller-1',
          isJarProduct: true,
        });

        for (const dto of [
          { name: 'Anything' },
          { description: 'd' },
          { isActive: false },
        ]) {
          await expect(
            sut.update('seller-1', 'jar-1', dto as any),
          ).rejects.toBeInstanceOf(BadRequestException);
        }
        expect(prisma.product.update).not.toHaveBeenCalled();
      });

      it('on a jar product, allows a price-only update (S9)', async () => {
        const { sut, prisma } = makeSut();
        (prisma.product.findFirst as jest.Mock).mockResolvedValue({
          id: 'jar-1',
          sellerId: 'seller-1',
          isJarProduct: true,
        });
        (prisma.product.update as jest.Mock).mockResolvedValue({
          id: 'jar-1',
          price: 250,
        });

        const res = await sut.update('seller-1', 'jar-1', {
          price: 250,
        });

        expect(prisma.product.update).toHaveBeenCalledWith({
          where: { id: 'jar-1' },
          data: { price: 250 },
        });
        expect(res).toEqual({ id: 'jar-1', price: 250 });
      });

      it('rejects renaming a regular product to the reserved name (S10)', async () => {
        const { sut, prisma } = makeSut();
        (prisma.product.findFirst as jest.Mock).mockResolvedValue({
          id: 'p-1',
          sellerId: 'seller-1',
          isJarProduct: false,
        });

        await expect(
          sut.update('seller-1', 'p-1', { name: 'Empty Jar' } as any),
        ).rejects.toBeInstanceOf(BadRequestException);
        expect(prisma.product.update).not.toHaveBeenCalled();
      });
    });

    describe('deactivate / restoreActive', () => {
      it('rejects deactivating the jar product (S11)', async () => {
        const { sut, prisma } = makeSut();
        (prisma.product.findFirst as jest.Mock).mockResolvedValue({
          id: 'jar-1',
          sellerId: 'seller-1',
          isJarProduct: true,
          isActive: true,
        });

        await expect(
          sut.deactivate('seller-1', 'jar-1'),
        ).rejects.toBeInstanceOf(BadRequestException);
        expect(prisma.product.update).not.toHaveBeenCalled();
      });

      it('rejects restoring/toggling active on the jar product (S11)', async () => {
        const { sut, prisma } = makeSut();
        (prisma.product.findFirst as jest.Mock).mockResolvedValue({
          id: 'jar-1',
          isActive: false,
          isJarProduct: true,
        });

        await expect(
          sut.restoreActive('seller-1', 'jar-1'),
        ).rejects.toBeInstanceOf(BadRequestException);
        expect(prisma.product.update).not.toHaveBeenCalled();
      });
    });

    describe('image ops', () => {
      it('uploadImages rejects on the jar product', async () => {
        const { sut, prisma, productImageStorage } = makeSut();
        (prisma.product.findFirst as jest.Mock).mockResolvedValue({
          id: 'jar-1',
          images: [],
          isJarProduct: true,
        });

        const files = [
          { mimetype: 'image/jpeg', buffer: Buffer.from('x') },
        ] as any;
        await expect(
          sut.uploadImages('seller-1', 'jar-1', files),
        ).rejects.toBeInstanceOf(BadRequestException);

        expect(productImageStorage.uploadProductImages).not.toHaveBeenCalled();
        expect(prisma.product.update).not.toHaveBeenCalled();
      });

      it('deleteImage rejects on the jar product', async () => {
        const { sut, prisma, productImageStorage } = makeSut();
        (prisma.product.findFirst as jest.Mock).mockResolvedValue({
          id: 'jar-1',
          images: ['a'],
          isJarProduct: true,
        });

        await expect(
          sut.deleteImage('seller-1', 'jar-1', 'a'),
        ).rejects.toBeInstanceOf(BadRequestException);

        expect(productImageStorage.deleteProductImage).not.toHaveBeenCalled();
        expect(prisma.product.update).not.toHaveBeenCalled();
      });
    });
  });

  describe('asImagePaths legacy normalization (indirect)', () => {
    it('accepts legacy string[] images and persists as string paths', async () => {
      const { sut, prisma, productImageStorage } = makeSut();
      (prisma.product.findFirst as jest.Mock).mockResolvedValue({
        id: 'p1',
        images: ['legacy-path'],
      });
      (productImageStorage.uploadProductImages as jest.Mock).mockResolvedValue([
        { path: 'x', publicUrl: 'y' },
      ]);
      (prisma.product.update as jest.Mock).mockResolvedValue({ id: 'p1' });

      const files = [
        { mimetype: 'image/jpeg', buffer: Buffer.from('x') },
      ] as any;
      await sut.uploadImages('seller-1', 'product-1', files);

      expect(prisma.product.update).toHaveBeenCalledWith({
        where: { id: 'product-1' },
        data: {
          images: ['legacy-path', 'y'],
        },
      });
    });
  });
});
