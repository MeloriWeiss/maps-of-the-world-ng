import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { Prisma, PrismaMainService } from '@wm/api/database-main';
import { OBJECT_STORAGE } from '@wm/api/shared';
import type { ObjectStorage } from '@wm/api/shared';
import {
  TEXTURE_CLEANUP_BATCH_SIZE,
  TEXTURE_CLEANUP_GRACE_MS,
  TEXTURE_CLEANUP_INTERVAL_MS,
} from './consts/texture-cleanup';
import { lockTextureHash } from './utils/texture-locks';

/** Освобождает файлы только после удаления всех библиотечных записей и ссылок сохранённых сцен. */
@Injectable()
export class TextureBlobCleanupService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  #logger = new Logger(TextureBlobCleanupService.name);
  #timer: ReturnType<typeof setInterval> | null = null;
  #running = false;

  constructor(
    private readonly prisma: PrismaMainService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
  ) {}

  onApplicationBootstrap() {
    void this.runCleanup().catch(() =>
      this.#logger.warn('Texture cleanup will be retried'),
    );
    this.#timer = setInterval(() => {
      void this.runCleanup().catch(() =>
        this.#logger.warn('Texture cleanup will be retried'),
      );
    }, TEXTURE_CLEANUP_INTERVAL_MS);
    this.#timer.unref();
  }

  onModuleDestroy() {
    if (this.#timer) clearInterval(this.#timer);
  }

  /**
   * Один ограниченный проход. Удаление записи текстуры не означает удаления её файла.
   * Перед обращением к MinIO файл блокируется и ссылки проверяются заново.
   * После удаления байтов сохраняется хеш и первоначальный владелец права публикации.
   */
  async runCleanup() {
    if (this.#running) return;
    this.#running = true;
    try {
      const textures = await this.prisma.texture.findMany({
        where: { deletedAt: { not: null }, sceneReferences: { none: {} } },
        orderBy: { deletedAt: 'asc' },
        take: TEXTURE_CLEANUP_BATCH_SIZE,
        select: { id: true },
      });
      for (const texture of textures) {
        await this.prisma.texture.deleteMany({
          where: {
            id: texture.id,
            deletedAt: { not: null },
            sceneReferences: { none: {} },
          },
        });
      }
      await this.prisma.texturePack.deleteMany({
        where: { deletedAt: { not: null }, textures: { none: {} } },
      });
      const unused = await this.prisma.textureFile.findMany({
        where: { deletedAt: null, textures: { none: {} } },
        take: TEXTURE_CLEANUP_BATCH_SIZE,
        select: { objectKey: true },
      });
      for (const file of unused) {
        await this.prisma.textureFileCleanup.upsert({
          where: { objectKey: file.objectKey },
          update: {},
          create: {
            objectKey: file.objectKey,
            notBefore: new Date(Date.now() + TEXTURE_CLEANUP_GRACE_MS),
          },
        });
      }
      const queued = await this.prisma.textureFileCleanup.findMany({
        where: { notBefore: { lte: new Date() } },
        orderBy: { notBefore: 'asc' },
        take: TEXTURE_CLEANUP_BATCH_SIZE,
      });
      for (const item of queued) {
        try {
          await this.prisma.$transaction(
            async (tx) => {
              const hint = await tx.textureFile.findUnique({
                where: { objectKey: item.objectKey },
                select: { sha256: true },
              });
              const sha256Hint =
                hint?.sha256 ??
                /^texture-files\/([a-f0-9]{64})\./.exec(item.objectKey)?.[1];
              if (sha256Hint) await lockTextureHash(tx, sha256Hint);
              await tx.$queryRaw(
                Prisma.sql`SELECT id FROM texture_files WHERE object_key = ${item.objectKey} FOR UPDATE`,
              );
              const file = await tx.textureFile.findUnique({
                where: { objectKey: item.objectKey },
              });
              if (
                file &&
                (await tx.texture.count({ where: { fileId: file.id } }))
              ) {
                await tx.textureFileCleanup.deleteMany({
                  where: { objectKey: item.objectKey },
                });
                return;
              }
              if (!file?.deletedAt) {
                if (file && !file.sha256) {
                  const sha256 = createHash('sha256')
                    .update(await this.storage.get(item.objectKey))
                    .digest('hex');
                  await tx.textureFile.update({
                    where: { id: file.id },
                    data: { sha256 },
                  });
                  // Сначала фиксируем происхождение в БД. Если процесс прервётся
                  // после удаления MinIO, следующий проход уже знает хеш файла.
                  return;
                }
                await this.storage.delete(item.objectKey);
                if (file)
                  await tx.textureFile.update({
                    where: { id: file.id },
                    data: { deletedAt: new Date() },
                  });
              }
              await tx.textureFileCleanup.deleteMany({
                where: { objectKey: item.objectKey },
              });
            },
            { timeout: 30_000 },
          );
        } catch {
          this.#logger.warn('A texture file cleanup will be retried');
        }
      }
    } finally {
      this.#running = false;
    }
  }
}
