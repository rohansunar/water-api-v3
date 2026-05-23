import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/services/prisma.service';

type LoggerLike = { log(message: string): void };

export async function ensureDefaultPlatformFee(
  prisma: PrismaService,
  logger?: LoggerLike,
) {
  const desiredFeePct = new Prisma.Decimal(5);
  const desiredWhatsappMonthlyFee = new Prisma.Decimal(1500);

  const currentActive = await prisma.platformFee.findFirst({
    where: { isActive: true },
    orderBy: { effectiveFrom: 'desc' },
  });

  const alreadySet =
    currentActive?.deliveryFeePct?.equals(desiredFeePct) &&
    currentActive?.saleFeePct?.equals(desiredFeePct) &&
    currentActive?.whatsappFee?.equals(desiredWhatsappMonthlyFee);

  if (alreadySet) return;

  await prisma.$transaction(async (tx) => {
    await tx.platformFee.updateMany({
      where: { isActive: true },
      data: { isActive: false },
    });
    await tx.platformFee.create({
      data: {
        deliveryFeePct: desiredFeePct,
        saleFeePct: desiredFeePct,
        whatsappFee: desiredWhatsappMonthlyFee,
        isActive: true,
        effectiveFrom: new Date(),
      },
    });
  });

  logger?.log(
    'Ensured default PlatformFee (saleFeePct=5, deliveryFeePct=5, whatsappMonthlyFee=1500).',
  );
}

