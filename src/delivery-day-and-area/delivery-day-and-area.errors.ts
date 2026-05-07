import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

export function translateUniqueViolation(err: unknown): unknown {
  if (
    err instanceof Prisma.PrismaClientKnownRequestError &&
    err.code === 'P2002'
  ) {
    return new ConflictException('Delivery day/area name already exists');
  }
  return err;
}
