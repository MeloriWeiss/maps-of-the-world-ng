import { Prisma, PrismaMainService } from '@wm/api/database-main';

const TRANSACTION_ATTEMPTS = 3;

/** Согласует публикацию и открытие; повторяет только конфликты сериализации. */
export async function newsTransaction<T>(
  prisma: PrismaMainService,
  operation: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await prisma.$transaction(operation, {
        isolationLevel: 'Serializable',
      });
    } catch (error) {
      if (
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        error.code !== 'P2034' ||
        attempt >= TRANSACTION_ATTEMPTS
      )
        throw error;
    }
  }
}
