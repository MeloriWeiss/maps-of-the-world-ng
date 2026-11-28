import { BadRequestException, Injectable } from '@nestjs/common';
import type { Prisma } from '@wm/api/database-main';
import { authConfig } from '@wm/shared/auth';
import { LEGAL_DOCUMENT_KEYS } from '@wm/shared/legal';
import { ConsentDocumentsService } from './consent-documents.service';

/** Записывает согласие на актуальный текст в транзакции регистрации аккаунта. */
@Injectable()
export class RegistrationConsentsService {
  constructor(private readonly documents: ConsentDocumentsService) {}

  /** Проверяет явное подтверждение и наличие номера редакции до создания аккаунта. */
  assertAccepted(accepted: boolean, version: string) {
    if (accepted !== true) {
      throw new BadRequestException(
        authConfig.personalDataConsent.required.message,
      );
    }
    if (typeof version !== 'string' || !version.trim()) {
      throw new BadRequestException(
        authConfig.personalDataConsent.version.message,
      );
    }
  }

  /** Общая блокировка публикации исключает смену текста между проверкой и записью. */
  async record(
    tx: Prisma.TransactionClient,
    userId: number,
    version: string,
    termsVersion: string,
  ) {
    const document = await this.documents.current(tx, true);
    const terms = await this.documents.current(
      tx,
      true,
      LEGAL_DOCUMENT_KEYS.termsOfUse,
    );
    if (document.version !== version) {
      throw new BadRequestException(
        authConfig.personalDataConsent.version.message,
      );
    }
    if (terms.version !== termsVersion) {
      throw new BadRequestException(
        'Редакция пользовательского соглашения изменилась. Обновите страницу.',
      );
    }
    await tx.userConsent.create({
      data: { userId, documentVersionId: document.id },
    });
    await tx.userConsent.create({
      data: { userId, documentVersionId: terms.id },
    });
  }
}
