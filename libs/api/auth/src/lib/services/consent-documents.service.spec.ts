import { ConflictException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaMainService } from '@wm/api/database-main';
import { LEGAL_DOCUMENT_KEYS } from '@wm/shared/legal';
import { ConsentDocumentsService } from './consent-documents.service';
import { createHash } from 'node:crypto';

/** Подменяет все запросы, не подключая Prisma к реальной БД. */
describe('публикация и решения по согласиям', () => {
  const prisma = new PrismaMainService(
    new ConfigService({
      MAIN_DATABASE_URL:
        'postgresql://test:test@localhost:5432/unused_consent_test',
    }),
  );
  const service = new ConsentDocumentsService(prisma);
  const body = 'Полный текст, введённый супер-администратором';
  const current = {
    id: 11,
    documentKey: LEGAL_DOCUMENT_KEYS.personalDataProcessing,
    version: 'v1',
    title: 'Согласие',
    body,
    bodyHash: createHash('sha256').update(body).digest('hex'),
    createdAt: new Date(),
  };
  const publication = {
    documentKey: current.documentKey,
    documentVersionId: current.id,
    updatedAt: new Date(),
    documentVersion: current,
  };
  const draft = {
    baseVersionId: current.id,
    version: 'new-admin-version',
    title: 'Новое согласие',
    body: 'Новый полный текст',
  };

  beforeEach(() => {
    jest.spyOn(prisma, '$transaction').mockImplementation(async (operation) => {
      if (typeof operation !== 'function')
        throw new Error('Expected interactive transaction');
      return operation(prisma);
    });
    jest.spyOn(prisma, '$queryRaw').mockResolvedValue([]);
    jest.spyOn(prisma, '$executeRaw').mockResolvedValue(0);
    jest
      .spyOn(prisma.consentPublication, 'findUnique')
      .mockResolvedValue(publication);
    jest
      .spyOn(prisma.consentPublication, 'createMany')
      .mockResolvedValue({ count: 1 });
    jest
      .spyOn(prisma.consentPublication, 'upsert')
      .mockResolvedValue(publication);
    jest
      .spyOn(prisma.consentDocumentVersion, 'createMany')
      .mockResolvedValue({ count: 1 });
    jest
      .spyOn(prisma.consentDocumentVersion, 'findUnique')
      .mockResolvedValue(current);
    jest
      .spyOn(prisma.consentDocumentVersion, 'create')
      .mockResolvedValue({ ...current, ...draft, id: 12 });
    jest.spyOn(prisma.adminAuditLog, 'create').mockResolvedValue({
      id: 1,
      actorId: 1,
      action: 'consent.publish',
      targetType: 'consent_document',
      targetId: '12',
      details: null,
      createdAt: new Date(),
    });
    jest.spyOn(prisma.userConsent, 'findUnique').mockResolvedValue(null);
    jest
      .spyOn(prisma.userConsentDismissal, 'findUnique')
      .mockResolvedValue(null);
    jest.spyOn(prisma.userConsent, 'upsert').mockResolvedValue({
      id: 1,
      userId: 7,
      documentVersionId: current.id,
      acceptedAt: new Date(),
    });
    jest.spyOn(prisma.userConsentDismissal, 'upsert').mockResolvedValue({
      id: 1,
      userId: 7,
      documentVersionId: current.id,
      dismissedAt: new Date(),
    });
    jest
      .spyOn(prisma.userConsentDismissal, 'deleteMany')
      .mockResolvedValue({ count: 0 });
  });
  afterEach(() => jest.restoreAllMocks());

  it('при пустой БД возвращает отсутствие документа без автоматического заполнения', async () => {
    jest.mocked(prisma.consentPublication.findUnique).mockResolvedValue(null);
    await expect(service.getCurrent()).resolves.toBeNull();
    await expect(service.pending(7)).resolves.toBeNull();
    expect(prisma.consentDocumentVersion.createMany).not.toHaveBeenCalled();
  });
  it('до первой публикации не позволяет зарегистрировать согласие', async () => {
    jest.mocked(prisma.consentPublication.findUnique).mockResolvedValue(null);
    await expect(service.current(prisma, true)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
  it('позволяет опубликовать самую первую редакцию из пустого состояния', async () => {
    jest.mocked(prisma.consentPublication.findUnique).mockResolvedValue(null);
    await expect(
      service.publish(1, { ...draft, baseVersionId: 0 }),
    ).resolves.toMatchObject({ id: 12 });
    expect(prisma.consentPublication.upsert).toHaveBeenCalled();
  });
  it('публикует новый текст, меняет указатель и пишет аудит в одной транзакции', async () => {
    const result = await service.publish(1, draft);
    expect(result.id).toBe(12);
    expect(prisma.consentPublication.upsert).toHaveBeenCalledWith({
      where: { documentKey: current.documentKey },
      create: { documentKey: current.documentKey, documentVersionId: 12 },
      update: { documentVersionId: 12 },
    });
    expect(prisma.adminAuditLog.create).toHaveBeenCalled();
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });
  it('отклоняет публикацию поверх устаревшей базы редактора', async () => {
    await expect(
      service.publish(1, { ...draft, baseVersionId: 1 }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.consentDocumentVersion.create).not.toHaveBeenCalled();
  });
  it('предлагает редакцию пользователю без решения', async () => {
    await expect(service.pending(7)).resolves.toEqual({
      id: current.id,
      version: current.version,
      title: current.title,
    });
  });
  it('не предлагает уже принятую редакцию', async () => {
    jest.mocked(prisma.userConsent.findUnique).mockResolvedValue({
      id: 1,
      userId: 7,
      documentVersionId: current.id,
      acceptedAt: new Date(),
    });
    await expect(service.pending(7)).resolves.toBeNull();
  });
  it('не предлагает редакцию после отказа', async () => {
    jest.mocked(prisma.userConsentDismissal.findUnique).mockResolvedValue({
      id: 1,
      userId: 7,
      documentVersionId: current.id,
      dismissedAt: new Date(),
    });
    await expect(service.pending(7)).resolves.toBeNull();
  });
  it('при согласии сохраняет подтверждение и убирает прежний отказ', async () => {
    await service.decide(7, current.id, true);
    expect(prisma.userConsent.upsert).toHaveBeenCalledWith({
      where: {
        userId_documentVersionId: { userId: 7, documentVersionId: current.id },
      },
      create: { userId: 7, documentVersionId: current.id },
      update: {},
    });
    expect(prisma.userConsentDismissal.deleteMany).toHaveBeenCalled();
  });
  it('сохраняет отказ без изменения состояния аккаунта и прежних согласий', async () => {
    await service.decide(7, current.id, false);
    expect(prisma.userConsentDismissal.upsert).toHaveBeenCalled();
    expect(prisma.userConsent.upsert).not.toHaveBeenCalled();
  });
  it('отклоняет решение по устаревшей редакции', async () => {
    await expect(service.decide(7, 1, true)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(prisma.userConsent.upsert).not.toHaveBeenCalled();
  });
  it('возвращает архивную редакцию без удаления текстов или подтверждений', async () => {
    const archived = { ...current, id: 5, version: 'previous' };
    jest
      .spyOn(prisma.consentDocumentVersion, 'findFirst')
      .mockResolvedValue(archived);
    jest
      .spyOn(prisma.consentPublication, 'update')
      .mockResolvedValue(publication);
    const result = await service.restore(
      1,
      { baseVersionId: current.id, documentVersionId: archived.id },
      LEGAL_DOCUMENT_KEYS.personalDataProcessing,
    );
    expect(result.id).toBe(archived.id);
    expect(prisma.consentPublication.update).toHaveBeenCalledWith({
      where: { documentKey: current.documentKey },
      data: { documentVersionId: archived.id },
    });
    expect(prisma.userConsent.upsert).not.toHaveBeenCalled();
    expect(prisma.userConsentDismissal.deleteMany).not.toHaveBeenCalled();
  });
  it('не возвращает редакцию другого вида документа', async () => {
    jest
      .spyOn(prisma.consentDocumentVersion, 'findFirst')
      .mockResolvedValue(null);
    await expect(
      service.restore(
        1,
        { baseVersionId: current.id, documentVersionId: 5 },
        LEGAL_DOCUMENT_KEYS.termsOfUse,
      ),
    ).rejects.toThrow('Редакция этого документа не найдена');
    expect(prisma.consentDocumentVersion.findFirst).toHaveBeenCalledWith({
      where: { id: 5, documentKey: LEGAL_DOCUMENT_KEYS.termsOfUse },
    });
  });
  it('защищает возврат от параллельной публикации', async () => {
    await expect(
      service.restore(
        1,
        { baseVersionId: 999, documentVersionId: 5 },
        LEGAL_DOCUMENT_KEYS.personalDataProcessing,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });
  it('использует отдельный ключ для пользовательского соглашения', async () => {
    await service.getCurrent(LEGAL_DOCUMENT_KEYS.termsOfUse);
    expect(prisma.consentPublication.findUnique).toHaveBeenCalledWith({
      where: { documentKey: LEGAL_DOCUMENT_KEYS.termsOfUse },
      include: { documentVersion: true },
    });
  });
});
