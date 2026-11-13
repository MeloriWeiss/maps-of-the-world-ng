import { Prisma, PrismaMainService } from '@wm/api/database-main';

const TRANSACTION_ATTEMPTS = 3;

/** Повторяет конфликтующие Serializable-транзакции без ручных SQL-блокировок. */
export async function surveyTransaction<T>(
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
