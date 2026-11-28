import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaMainService } from '@wm/api/database-main';
import type { Prisma } from '@wm/api/database-main';
import { LEGAL_DOCUMENT_KEYS, CONSENT_LIMITS } from '@wm/shared/legal';
import type {
  ConsentVersionSummary,
  PublishedConsent,
  PublishConsent,
  LegalDocumentKey,
  LegalDocumentSummary,
  RestoreDocumentPublication,
} from '@wm/shared/legal';
import { createHash } from 'node:crypto';

/**
 * Владеет опубликованными редакциями и решениями пользователей.
 * Тексты находятся только в БД и публикуются супер-администратором.
 * Отказ скрывает предложение этой версии и не ограничивает доступ к сервису.
 */
@Injectable()
export class ConsentDocumentsService {
  constructor(private readonly prisma: PrismaMainService) {}

  /** Возвращает опубликованную редакцию; отсутствие публикации запрещает только новую регистрацию. */
  async current(
    tx: Prisma.TransactionClient = this.prisma,
    lock = false,
    documentKey: LegalDocumentKey = LEGAL_DOCUMENT_KEYS.personalDataProcessing,
  ) {
    const key = documentKey;
    if (lock) {
      await tx.$queryRaw`SELECT document_key FROM consent_publications
        WHERE document_key = ${key} FOR SHARE`;
    }
    const publication = await tx.consentPublication.findUnique({
      where: { documentKey: key },
      include: { documentVersion: true },
    });
    if (!publication)
      throw new ServiceUnavailableException('Документ ещё не опубликован');
    return publication.documentVersion;
  }

  /** Пустое состояние доступно админке до публикации первой редакции. */
  async getCurrent(
    documentKey: LegalDocumentKey = LEGAL_DOCUMENT_KEYS.personalDataProcessing,
  ): Promise<PublishedConsent | null> {
    const publication = await this.prisma.consentPublication.findUnique({
      where: { documentKey },
      include: { documentVersion: true },
    });
    return publication ? this.#view(publication.documentVersion) : null;
  }

  async getVersion(
    id: number,
    documentKey: LegalDocumentKey = LEGAL_DOCUMENT_KEYS.personalDataProcessing,
  ): Promise<PublishedConsent> {
    const version = await this.prisma.consentDocumentVersion.findFirst({
      where: { id, documentKey },
    });
    if (!version) throw new NotFoundException('Редакция не найдена');
    return this.#view(version);
  }

  async list(
    documentKey: LegalDocumentKey = LEGAL_DOCUMENT_KEYS.personalDataProcessing,
  ): Promise<PublishedConsent[]> {
    const versions = await this.prisma.consentDocumentVersion.findMany({
      where: { documentKey },
      orderBy: { id: 'desc' },
      take: CONSENT_LIMITS.historySize,
    });
    return versions.map((version) => this.#view(version));
  }

  /** Публикует редакцию атомарно с указателем и журналом действий; старый текст не меняется. */
  async publish(
    actorId: number,
    draft: PublishConsent,
    documentKey: LegalDocumentKey = LEGAL_DOCUMENT_KEYS.personalDataProcessing,
  ): Promise<PublishedConsent> {
    const title = draft.title.trim();
    if (!title || !draft.body.trim())
      throw new BadRequestException('Заполните название и текст');

    try {
      return await this.prisma.$transaction(async (tx) => {
        // Сериализуем публикации, включая самую первую, когда строки указателя ещё нет.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${documentKey}, 0))`;
        const publication = await tx.consentPublication.findUnique({
          where: { documentKey },
        });
        const previousVersionId = publication?.documentVersionId ?? 0;
        if (previousVersionId !== draft.baseVersionId) {
          throw new ConflictException(
            'Уже опубликована другая редакция. Обновите страницу.',
          );
        }

        const created = await tx.consentDocumentVersion.create({
          data: {
            documentKey,
            version: draft.version,
            title,
            body: draft.body,
            bodyHash: this.#hash(draft.body),
          },
        });
        await tx.consentPublication.upsert({
          where: { documentKey },
          create: {
            documentKey,
            documentVersionId: created.id,
          },
          update: { documentVersionId: created.id },
        });
        await tx.adminAuditLog.create({
          data: {
            actorId,
            action: 'document.publish',
            targetType: 'legal_document',
            targetId: String(created.id),
            details: {
              version: created.version,
              documentKey,
              previousVersionId,
            },
          },
        });
        return this.#view(created);
      });
    } catch (error: unknown) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Этот номер редакции уже использован');
      }
      throw error;
    }
  }

  /** Вызывается только при входе/восстановлении аккаунта, а не на каждом API-действии. */
  async pending(
    userId: number,
    documentKey: LegalDocumentKey = LEGAL_DOCUMENT_KEYS.personalDataProcessing,
  ): Promise<ConsentVersionSummary | null> {
    const current = await this.getCurrent(documentKey);
    if (!current) return null;
    const where = {
      userId_documentVersionId: { userId, documentVersionId: current.id },
    };
    const accepted = await this.prisma.userConsent.findUnique({
      where,
      select: { id: true },
    });
    if (accepted) return null;
    const dismissed = await this.prisma.userConsentDismissal.findUnique({
      where,
      select: { id: true },
    });
    if (dismissed) return null;
    return { id: current.id, version: current.version, title: current.title };
  }

  /** Решение относится к прочитанной редакции; старое согласие отказом не отзывается. */
  async decide(
    userId: number,
    versionId: number,
    accepted: boolean,
    documentKey: LegalDocumentKey = LEGAL_DOCUMENT_KEYS.personalDataProcessing,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const current = await this.current(tx, true, documentKey);
      if (current.id !== versionId)
        throw new ConflictException(
          'Редакция изменилась. Обновите страницу и ознакомьтесь с новым текстом.',
        );
      const where = {
        userId_documentVersionId: { userId, documentVersionId: current.id },
      };
      if (accepted) {
        await tx.userConsent.upsert({
          where,
          create: { userId, documentVersionId: current.id },
          update: {},
        });
        await tx.userConsentDismissal.deleteMany({
          where: { userId, documentVersionId: current.id },
        });
      } else {
        // Повторное решение не удаляет и не перезаписывает ранее полученное согласие.
        const existing = await tx.userConsent.findUnique({
          where,
          select: { id: true },
        });
        if (!existing) {
          await tx.userConsentDismissal.upsert({
            where,
            create: { userId, documentVersionId: current.id },
            update: {},
          });
        }
      }
      return { versionId: current.id };
    });
  }

  /** Возвращает предложения обоих документов один раз при входе, без проверок остальных API-действий. */
  async pendingAll(userId: number): Promise<LegalDocumentSummary[]> {
    const proposals = await Promise.all(
      Object.values(LEGAL_DOCUMENT_KEYS).map(async (documentKey) => {
        const proposal = await this.pending(userId, documentKey);
        return proposal ? { ...proposal, documentKey } : null;
      }),
    );
    return proposals.filter(
      (proposal): proposal is LegalDocumentSummary => proposal !== null,
    );
  }

  /** Возвращает архивную редакцию в публикацию. Тексты и подтверждения не удаляются и не переносятся. */
  async restore(
    actorId: number,
    request: RestoreDocumentPublication,
    documentKey: LegalDocumentKey,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${documentKey}, 0))`;
      const publication = await tx.consentPublication.findUnique({
        where: { documentKey },
      });
      if (
        !publication ||
        publication.documentVersionId !== request.baseVersionId
      ) {
        throw new ConflictException(
          'Текущая редакция изменилась. Обновите список.',
        );
      }
      const version = await tx.consentDocumentVersion.findFirst({
        where: { id: request.documentVersionId, documentKey },
      });
      if (!version)
        throw new NotFoundException('Редакция этого документа не найдена');
      if (version.id === publication.documentVersionId)
        return this.#view(version);
      await tx.consentPublication.update({
        where: { documentKey },
        data: { documentVersionId: version.id },
      });
      await tx.adminAuditLog.create({
        data: {
          actorId,
          action: 'document.restore',
          targetType: 'legal_document',
          targetId: String(version.id),
          details: {
            documentKey,
            previousVersionId: publication.documentVersionId,
            version: version.version,
          },
        },
      });
      return this.#view(version);
    });
  }

  #hash(body: string): string {
    return createHash('sha256').update(body, 'utf8').digest('hex');
  }

  #view(version: {
    id: number;
    version: string;
    title: string;
    body: string;
    bodyHash: string;
    createdAt: Date;
  }): PublishedConsent {
    return {
      id: version.id,
      version: version.version,
      title: version.title,
      body: version.body,
      bodyHash: version.bodyHash,
      createdAt: version.createdAt.toISOString(),
    };
  }
}
