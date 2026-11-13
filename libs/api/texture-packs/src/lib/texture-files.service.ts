import {
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { Prisma, PrismaMainService } from '@wm/api/database-main';
import { imageExtension, OBJECT_STORAGE } from '@wm/api/shared';
import type { ObjectStorage } from '@wm/api/shared';
import type { UploadedTextureFile } from './texture-file.interface';
import { lockTextureFile, lockTextureHash } from './utils/texture-locks';
import { TEXTURE_CLEANUP_GRACE_MS } from './consts/texture-cleanup';

/** Общие неизменяемые файлы: вычисляет хеши и переиспользует байты при повторной загрузке. */
@Injectable()
export class TextureFilesService {
  #hashing: Promise<void> | null = null;
  #logger = new Logger(TextureFilesService.name);

  constructor(
    private readonly prisma: PrismaMainService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
  ) {}

  /** Старым файлам хеш добавляется чтением MinIO, без перезагрузки или смены ключей. */
  ensureHashes() {
    this.#hashing ??= this.#backfillHashes().catch((error: unknown) => {
      this.#hashing = null;
      throw error;
    });
    return this.#hashing;
  }

  async #backfillHashes() {
    let unavailable = false;
    const files = await this.prisma.textureFile.findMany({
      where: { sha256: null },
      orderBy: { createdAt: 'asc' },
    });
    for (const file of files) {
      try {
        const body = await this.storage.get(file.objectKey);
        const sha256 = createHash('sha256').update(body).digest('hex');
        await this.prisma.textureFile.updateMany({
          where: { id: file.id, sha256: null },
          data: { sha256 },
        });
      } catch {
        unavailable = true;
        this.#logger.warn(`Не удалось вычислить хеш файла текстуры ${file.id}`);
      }
    }
    if (unavailable) {
      throw new ServiceUnavailableException(
        'Не удалось проверить исходные файлы текстур. Повторите загрузку после восстановления хранилища.',
      );
    }
  }

  /**
   * Вызывается внутри транзакции загрузки. Блокировка файла удерживается до создания
   * пользовательской записи. Новые байты записываются под адресом SHA-256.
   */
  async forUpload(
    tx: Prisma.TransactionClient,
    accountId: number,
    upload: UploadedTextureFile,
  ) {
    const sha256 = createHash('sha256').update(upload.buffer).digest('hex');
    await lockTextureHash(tx, sha256);
    const existing = await tx.textureFile.findFirst({
      where: { sha256 },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    if (existing) {
      await lockTextureFile(tx, existing.id);
      const current = await tx.textureFile.findUniqueOrThrow({
        where: { id: existing.id },
      });
      // После сбоя между удалением MinIO и фиксацией БД запись могла остаться
      // активной без ссылок. Повторная загрузка восстанавливает байты под тем же ключом.
      if (
        !current.deletedAt &&
        (await tx.texture.count({ where: { fileId: current.id } }))
      )
        return current;
      await this.storage.put({
        key: current.objectKey,
        body: upload.buffer,
        contentType: upload.mimetype,
      });
      return tx.textureFile.update({
        where: { id: current.id },
        data: { deletedAt: null },
      });
    }
    const file = await tx.textureFile.upsert({
      where: { id: sha256 },
      update: {},
      create: {
        id: sha256,
        sha256,
        publicationOwnerId: accountId,
        objectKey: `texture-files/${sha256}.${imageExtension(upload.mimetype)}`,
      },
    });
    await lockTextureFile(tx, file.id);
    await this.storage.put({
      key: file.objectKey,
      body: upload.buffer,
      contentType: upload.mimetype,
    });
    return file;
  }

  /** Ошибка метаданных ставит возможный бесхозный файл в очередь, а не удаляет общий объект вслепую. */
  async queueFailedUpload(upload: UploadedTextureFile) {
    const sha256 = createHash('sha256').update(upload.buffer).digest('hex');
    await this.prisma.$transaction(async (tx) => {
      await lockTextureHash(tx, sha256);
      const file = await tx.textureFile.findFirst({ where: { sha256 } });
      if (file && (await tx.texture.count({ where: { fileId: file.id } })))
        return;
      const objectKey =
        file?.objectKey ??
        `texture-files/${sha256}.${imageExtension(upload.mimetype)}`;
      await tx.textureFileCleanup.upsert({
        where: { objectKey },
        update: {},
        create: {
          objectKey,
          notBefore: new Date(Date.now() + TEXTURE_CLEANUP_GRACE_MS),
        },
      });
    });
  }
}
