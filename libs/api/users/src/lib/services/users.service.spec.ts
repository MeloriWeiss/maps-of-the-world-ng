import { NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaMainService } from '@wm/api/database-main';
import { ConsentDocumentsService } from '@wm/api/auth';
import { UserRole, UserStatus } from '@wm/shared/users';
import { UsersService } from './users.service';

/** Проверяет статус согласия в существующем users/me без отдельного клиентского запроса. */
describe('users/me и предложение согласия', () => {
  const prisma = new PrismaMainService(
    new ConfigService({
      MAIN_DATABASE_URL:
        'postgresql://test:test@localhost:5432/unused_consent_test',
    }),
  );
  const documents = new ConsentDocumentsService(prisma);
  const service = new UsersService(prisma, documents);
  afterEach(() => jest.restoreAllMocks());

  it('возвращает предложение редакции вместе с безопасными данными пользователя', async () => {
    jest.spyOn(prisma.user, 'findUnique').mockResolvedValue({
      id: 7,
      email: 'test@example.com',
      username: 'user',
      passwordHash: 'secret-hash',
      role: UserRole.user,
      status: UserStatus.active,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const pending = {
      id: 11,
      version: 'v2',
      title: 'Согласие',
      documentKey: 'personal-data-processing',
    } as const;
    jest.spyOn(documents, 'pendingAll').mockResolvedValue([pending]);
    const result = await service.getMe(7);
    expect(result.pendingConsent).toEqual(pending);
    expect(result).not.toHaveProperty('passwordHash');
    expect(documents.pendingAll).toHaveBeenCalledWith(7);
  });
  it('не запрашивает предложение для несуществующего аккаунта', async () => {
    jest.spyOn(prisma.user, 'findUnique').mockResolvedValue(null);
    jest.spyOn(documents, 'pendingAll');
    await expect(service.getMe(7)).rejects.toBeInstanceOf(NotFoundException);
    expect(documents.pendingAll).not.toHaveBeenCalled();
  });
});
