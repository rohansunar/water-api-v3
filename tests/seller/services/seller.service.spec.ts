import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { SellerService } from 'src/seller/services/seller.service';
import type { PrismaService } from 'src/prisma/services/prisma.service';

const noopOtp = () => ({ issue: jest.fn(), verify: jest.fn() });
const noopJwt = () => ({ signAsync: jest.fn() });

const makeSut = (seed: { seller?: unknown; updateError?: unknown } = {}) => {
  const prisma = {
    seller: {
      findUnique: jest.fn().mockResolvedValue(seed.seller ?? null),
      update: seed.updateError
        ? jest.fn().mockRejectedValue(seed.updateError)
        : jest.fn().mockResolvedValue({ ...seed.seller, ...seed.seller }),
    },
  } as unknown as PrismaService;

  const sut = new SellerService(prisma, noopOtp() as any, noopJwt() as any);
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
});
