import { ConfigService } from '@nestjs/config';
import { S3ObjectStorageService } from '@wm/api/shared';
import { createHash } from 'node:crypto';
import type { PrismaClient } from '../../generated/prisma/client';
import { assertDevelopmentSeedAllowed } from '../seed/seed-environment';
import { SEED_PASSWORD } from '../seed/users';
import {
  TEXTURE_IMPORT_NAMESPACE,
  TEXTURE_IMPORT_PACKS,
  TEXTURE_IMPORT_PROFILE,
} from './consts';
import type { TextureImportResult } from './interfaces';
import { prepareTextureImport } from './manifest';
import { ensureTextureImportProfile } from './profile';

/** Стабильный UUIDv5 связывает запись с владельцем, исходником и его содержимым. */
function importId(value: string) {
  const namespace = Buffer.from(
    TEXTURE_IMPORT_NAMESPACE.replaceAll('-', ''),
    'hex',
  );
  const bytes = createHash('sha1')
    .update(namespace)
    .update(value)
    .digest()
    .subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Дополняет dev-библиотеку всеми готовыми PNG без очистки пользовательских данных.
 *
 * Сначала проверяет весь набор и доступность MinIO. Затем создаёт профиль,
 * опубликованные наборы и недостающие текстуры. Существующие наборы публикует,
 * сохраняя дату прежней публикации; существующие текстуры не обновляет,
 * скрытые/удалённые сущности не восстанавливает. Новое содержимое исходника
 * получает новый ID и object key, сохраняя версии, используемые картами.
 * Загрузка файла предшествует записи метаданных; прерванный импорт можно повторить.
 */
export async function importDevelopmentTextures(
  prisma: PrismaClient,
): Promise<TextureImportResult> {
  assertDevelopmentSeedAllowed();
  const prepared = await prepareTextureImport();
  const storage = new S3ObjectStorageService(new ConfigService(process.env));
  await storage.checkAvailability();
  const accountId = await ensureTextureImportProfile(prisma);
  const result: TextureImportResult = {
    accountId,
    created: 0,
    skipped: 0,
    packs: 0,
  };

  for (const definition of TEXTURE_IMPORT_PACKS) {
    const entries = prepared.filter((entry) => entry.kind === definition.kind);
    if (!entries.length) continue;
    const packId = importId(`pack:${accountId}:${definition.kind}`);
    const pack = await prisma.texturePack.upsert({
      where: { id: packId },
      update: {},
      create: {
        id: packId,
        accountId,
        name: definition.name,
        description: definition.description,
        isPublished: true,
        publishedAt: new Date(),
      },
    });
    if (pack.accountId !== accountId || pack.deletedAt || pack.isHidden) {
      throw new Error(
        'Набор библиотеки недоступен; импорт не восстанавливает удалённые или скрытые наборы',
      );
    }
    const savedCopies = await prisma.texture.count({
      where: {
        packId,
        deletedAt: null,
        OR: [
          { isCopy: true },
          { file: { publicationOwnerId: { not: accountId } } },
          { file: { publicationOwnerId: null } },
        ],
      },
    });
    if (savedCopies)
      throw new Error(
        'Набор библиотеки содержит чужие сохранённые текстуры и не может быть опубликован',
      );
    if (!pack.isPublished || !pack.publishedAt) {
      const published = await prisma.texturePack.updateMany({
        where: { id: packId, accountId, deletedAt: null, isHidden: false },
        data: {
          isPublished: true,
          publishedAt: pack.publishedAt ?? new Date(),
        },
      });
      if (published.count !== 1) {
        throw new Error('Набор библиотеки стал недоступен перед публикацией');
      }
    }
    result.packs++;
    for (const entry of entries) {
      const id = importId(`texture:${accountId}:${entry.id}:${entry.sha256}`);
      const objectKey = `dev-texture-library/${accountId}/${id}/${entry.sha256}.png`;
      const existing = await prisma.texture.findUnique({ where: { id } });
      if (existing) {
        if (
          existing.accountId !== accountId ||
          existing.packId !== packId ||
          existing.objectKey !== objectKey ||
          existing.kind !== entry.kind ||
          existing.deletedAt
        ) {
          throw new Error(`Запись текстуры изменена или удалена: ${entry.id}`);
        }
        await prisma.textureFile.updateMany({
          where: { id: existing.fileId, sha256: null },
          data: { sha256: entry.sha256 },
        });
        result.skipped++;
        continue;
      }
      await storage.put({
        key: objectKey,
        body: entry.body,
        contentType: 'image/png',
      });
      await prisma.texture.create({
        data: {
          id,
          owner: { connect: { id: accountId } },
          pack: { connect: { id: packId } },
          objectKey,
          file: {
            connectOrCreate: {
              where: { objectKey },
              create: {
                objectKey,
                sha256: entry.sha256,
                publicationOwnerId: accountId,
              },
            },
          },
          name: entry.name,
          kind: entry.kind,
          mimeType: 'image/png',
          size: entry.body.length,
          width: entry.width,
          height: entry.height,
        },
      });
      result.created++;
    }
  }
  console.log(
    `Импорт текстур: добавлено ${result.created}, пропущено ${result.skipped}, наборов ${result.packs}.`,
  );
  console.log(
    `Dev-профиль: ${TEXTURE_IMPORT_PROFILE.email}; начальный пароль: ${SEED_PASSWORD} (при повторном запуске не меняется).`,
  );
  console.log(
    'Наборы опубликованы в каталоге. Для работы с ними в редакторе войдите под этим профилем.',
  );
  return result;
}
