import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { SellerService } from './seller.service';
import type { PrismaService } from '../../prisma/services/prisma.service';
import { ensureEmptyJarProduct } from '../../product/jar-product.util';

jest.mock('../../product/jar-product.util');

const mockedEnsureEmptyJarProduct =
  ensureEmptyJarProduct as jest.MockedFunction<typeof ensureEmptyJarProduct>;
mockedEnsureEmptyJarProduct.mockResolvedValue(undefined);

const noopOtp = () => ({ issue: jest.fn(), verify: jest.fn() });
const noopJwt = () => ({ signAsync: jest.fn() });
const noopSubscription = () => ({
  ensureTrialSubscription: jest.fn().mockResolvedValue(undefined),
  getCurrentSubscription: jest.fn().mockResolvedValue(null),
});
const noopWallet = () => ({
  ensureWalletExists: jest.fn().mockResolvedValue(undefined),
});

const makeSut = (
  seed: {
    seller?: Record<string, unknown> | null;
    updateError?: unknown;
    upsertResult?: Record<string, unknown>;
    upsertCreateInput?: Record<string, unknown>;
  } = {},
) => {
  const seller = seed.seller ?? null;
  const upsertResult = seed.upsertResult ?? {
    ...seller,
    ...seller,
    isActive: true,
  };

  const prisma = {
    seller: {
      findUnique: jest.fn().mockResolvedValue(seller),
      update: seed.updateError
        ? jest.fn().mockRejectedValue(seed.updateError)
        : jest.fn().mockResolvedValue({ ...seller, ...seller }),
      upsert: jest.fn().mockResolvedValue(upsertResult),
    },
  } as unknown as PrismaService;

  const sut = new SellerService(
    prisma,
    noopOtp() as any,
    noopJwt() as any,
    noopSubscription() as any,
    noopWallet() as any,
  );
  return { sut, prisma };
};

const makeP2002 = (target: string[]) =>
  new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: 'test',
    meta: { target },
  });

describe('SellerService', () => {
  describe('getMe', () => {
    it('throws NotFoundException when seller does not exist', async () => {
      const { sut } = makeSut({ seller: null });

      await expect(sut.getMe('nonexistent')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('updateProfile', () => {
    it('throws BadRequestException when email is empty string', async () => {
      const { sut } = makeSut({ seller: { id: 's1' } });

      await expect(
        sut.updateProfile('s1', { email: '' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('throws BadRequestException when email is whitespace-only', async () => {
      const { sut } = makeSut({ seller: { id: 's1' } });

      await expect(
        sut.updateProfile('s1', { email: '   ' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('throws ConflictException when email already in use', async () => {
      const { sut } = makeSut({
        seller: { id: 's1' },
        updateError: makeP2002(['email']),
      });

      await expect(
        sut.updateProfile('s1', { email: 'taken@example.com' }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('passes through non-email P2002 errors', async () => {
      const err = makeP2002(['phone']);
      const { sut } = makeSut({ seller: { id: 's1' }, updateError: err });

      await expect(
        sut.updateProfile('s1', { phone: 'new-phone' }),
      ).rejects.toBe(err);
    });
  });

  describe('verifyOtp', () => {
    const basePrisma = (existingSeller: Record<string, unknown> | null) => {
      const upsertImpl = jest.fn(
        async (args: {
          create?: Record<string, unknown>;
          update?: Record<string, unknown>;
        }) => {
          const base = { id: 'seller-id', phone: '9999999999', isActive: true };
          if (existingSeller && args.update) {
            return { ...base, ...existingSeller, ...args.update };
          }
          if (args.create) {
            return { ...base, ...args.create };
          }
          return { ...base, ...existingSeller };
        },
      );

      return {
        seller: {
          findUnique: jest.fn().mockResolvedValue(existingSeller),
          upsert: upsertImpl,
          update: jest.fn(),
        },
        product: {
          findFirst: jest.fn().mockResolvedValue(null),
          create: jest.fn().mockResolvedValue({ id: 'product-id' }),
        },
      } as unknown as PrismaService;
    };

    it('generates sellerCode for a new seller', async () => {
      const prisma = basePrisma(null);
      const sut = new SellerService(
        prisma,
        { issue: jest.fn(), verify: jest.fn() } as any,
        { signAsync: jest.fn().mockResolvedValue('token') } as any,
        noopSubscription() as any,
        noopWallet() as any,
      );

      const result = await sut.verifyOtp('9999999999', '123456');

      expect(result.data.sellerCode).not.toBeNull();
      expect(result.data.sellerCode).toMatch(/^SLR-[A-F0-9]{6}$/);
      expect(prisma.seller.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({
            sellerCode: expect.stringMatching(/^SLR-[A-F0-9]{6}$/),
          }),
        }),
      );
    });

    it('preserves existing sellerCode for an existing seller', async () => {
      const existingSeller = {
        id: 'existing-seller',
        phone: '8888888888',
        isActive: true,
        sellerCode: 'SLR-EXIST01',
      };

      const prisma = basePrisma(existingSeller);
      const sut = new SellerService(
        prisma,
        { issue: jest.fn(), verify: jest.fn() } as any,
        { signAsync: jest.fn().mockResolvedValue('token') } as any,
        noopSubscription() as any,
        noopWallet() as any,
      );

      const result = await sut.verifyOtp('8888888888', '123456');

      expect(result.data.sellerCode).toBe('SLR-EXIST01');
      expect(prisma.seller.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          update: expect.objectContaining({
            sellerCode: 'SLR-EXIST01',
          }),
        }),
      );
    });

    it('generates sellerCode for existing seller without one', async () => {
      const existingSeller = {
        id: 'no-id-seller',
        phone: '7777777777',
        isActive: true,
        sellerCode: null,
      };

      const prisma = basePrisma(existingSeller);
      const sut = new SellerService(
        prisma,
        { issue: jest.fn(), verify: jest.fn() } as any,
        { signAsync: jest.fn().mockResolvedValue('token') } as any,
        noopSubscription() as any,
        noopWallet() as any,
      );

      const result = await sut.verifyOtp('7777777777', '123456');

      expect(result.data.sellerCode).not.toBeNull();
      expect(result.data.sellerCode).toMatch(/^SLR-[A-F0-9]{6}$/);
      expect(prisma.seller.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          update: expect.objectContaining({
            sellerCode: expect.stringMatching(/^SLR-[A-F0-9]{6}$/),
          }),
        }),
      );
    });

    it('throws UnauthorizedException when seller is inactive', async () => {
      const existingSeller = {
        id: 'inactive-seller',
        phone: '6666666666',
        isActive: false,
        sellerCode: 'SLR-INACT01',
      };

      const prisma = basePrisma(existingSeller);
      const sut = new SellerService(
        prisma,
        { issue: jest.fn(), verify: jest.fn() } as any,
        { signAsync: jest.fn().mockResolvedValue('token') } as any,
        noopSubscription() as any,
        noopWallet() as any,
      );

      await expect(
        sut.verifyOtp('6666666666', '123456'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });
});
