import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaMainService } from '@wm/api/database-main';
import { RegistrationConsentsService } from './registration-consents.service';
import { ConsentDocumentsService } from './consent-documents.service';

/** Запросы Prisma подменены: тесты не подключаются к БД. */
describe('регистрация с опубликованной редакцией', () => {
  const prisma = new PrismaMainService(
    new ConfigService({
      MAIN_DATABASE_URL:
        'postgresql://test:test@localhost:5432/unused_consent_test',
    }),
  );
  const documents = new ConsentDocumentsService(prisma);
  const service = new RegistrationConsentsService(documents);
  const archived = {
    id: 11,
    documentKey: 'personal-data-processing',
    version: 'admin-version-2',
    title: 'Согласие',
    body: 'Новый текст',
    bodyHash: 'hash',
    createdAt: new Date(),
  };

  beforeEach(() => {
    jest
      .spyOn(prisma.consentPublication, 'findUnique')
      .mockImplementation(async (args) => {
        const document =
          args.where.documentKey === 'terms-of-use'
            ? {
                ...archived,
                id: 12,
                documentKey: 'terms-of-use',
                version: 'terms-2',
              }
            : archived;
        return {
          documentKey: document.documentKey,
          documentVersionId: document.id,
          updatedAt: new Date(),
          documentVersion: document,
        };
      });
    jest.spyOn(prisma, '$queryRaw').mockResolvedValue([]);
    jest.spyOn(prisma.userConsent, 'create').mockResolvedValue({
      id: 1,
      userId: 7,
      documentVersionId: archived.id,
      acceptedAt: new Date(),
    });
  });
  afterEach(() => jest.restoreAllMocks());

  it('требует явное подтверждение и непустую версию', () => {
    expect(() => service.assertAccepted(false, archived.version)).toThrow(
      BadRequestException,
    );
    expect(() => service.assertAccepted(true, '')).toThrow(BadRequestException);
    expect(() => service.assertAccepted(true, archived.version)).not.toThrow();
  });
  it('принимает версию из БД, которая отличается от встроенной версии исходников', async () => {
    await service.record(prisma, 7, archived.version, 'terms-2');
    expect(prisma.userConsent.create).toHaveBeenCalledWith({
      data: { userId: 7, documentVersionId: archived.id },
    });
    expect(prisma.$queryRaw).toHaveBeenCalled();
    expect(prisma.userConsent.create).toHaveBeenCalledTimes(2);
    expect(prisma.userConsent.create).toHaveBeenNthCalledWith(2, {
      data: { userId: 7, documentVersionId: 12 },
    });
  });
  it('отклоняет устаревшую версию до записи согласия', async () => {
    await expect(
      service.record(prisma, 7, 'old-version', 'terms-2'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.userConsent.create).not.toHaveBeenCalled();
  });
  it('отклоняет устаревшее соглашение до сохранения обоих подтверждений', async () => {
    await expect(
      service.record(prisma, 7, archived.version, 'old-terms'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.userConsent.create).not.toHaveBeenCalled();
  });
});
