import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, PrismaMainService } from '@wm/api/database-main';
import { OBJECT_STORAGE, validateUploadedImage } from '@wm/api/shared';
import type { ObjectStorage } from '@wm/api/shared';
import { UploadedTextureFile } from './texture-file.interface';
import { TextureKind } from '@wm/shared/workshop';
import { TextureFilesService } from './texture-files.service';
import { lockTexturePacks } from './utils/texture-locks';
import { textureSelect } from './utils/texture-pack.select';

/** Проверяет и сохраняет файлы текстур, а также предоставляет их содержимое. */
@Injectable()
export class TexturesService {
  constructor(
    private readonly prisma: PrismaMainService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
    private readonly files: TextureFilesService,
  ) {}

  async upload(
    accountId: number,
    name: string,
    file: UploadedTextureFile,
    packId: string,
    kind: TextureKind = 'SURFACE',
  ) {
    this.validateFile(file);

    await this.files.ensureHashes();
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          await lockTexturePacks(tx, [packId]);
          const pack = await tx.texturePack.findFirst({
            where: { id: packId, accountId, deletedAt: null },
            select: { isPublished: true },
          });
          if (!pack) throw new NotFoundException('Texture pack not found');
          const shared = await this.files.forUpload(tx, accountId, file);
          const isCopy = shared.publicationOwnerId !== accountId;
          if (isCopy && pack.isPublished) {
            throw new BadRequestException(
              'Этот файл принадлежит другому автору. Добавьте его в личный неопубликованный набор.',
            );
          }
          const existing = await tx.texture.findFirst({
            where: { packId, accountId, fileId: shared.id, deletedAt: null },
            select: textureSelect,
          });
          if (existing) return existing;
          const source = isCopy
            ? await tx.texture.findFirst({
                where: { fileId: shared.id, isCopy: false },
                select: { id: true },
              })
            : null;
          return tx.texture.create({
            data: {
              name,
              kind,
              objectKey: shared.objectKey,
              fileId: shared.id,
              isCopy,
              sourceTextureId: source?.id,
              mimeType: file.mimetype,
              size: file.size,
              accountId,
              packId,
            },
            select: textureSelect,
          });
        },
        { timeout: 30_000 },
      );
    } catch (error: unknown) {
      await this.files.queueFailedUpload(file).catch(() => undefined);
      throw error;
    }
  }

  validateFile(file: UploadedTextureFile) {
    validateUploadedImage(file);
  }

  #readableTexture(id: string, accountId?: number): Prisma.TextureWhereInput {
    return {
      id,
      OR: [
        {
          accountId: accountId ?? -1,
          deletedAt: null,
          pack: { deletedAt: null },
        },
        {
          deletedAt: null,
          pack: { isPublished: true, isHidden: false, deletedAt: null },
        },
        {
          sceneReferences: {
            some: {
              page: {
                map: {
                  OR: [
                    { accountId: accountId ?? -1 },
                    { isPublished: true, isHidden: false },
                  ],
                },
              },
            },
          },
        },
      ],
    };
  }

  async getFile(id: string, accountId?: number) {
    const texture = await this.prisma.texture.findFirst({
      where: this.#readableTexture(id, accountId),
      select: { file: { select: { objectKey: true } }, mimeType: true },
    });
    if (!texture) throw new NotFoundException('Texture not found');

    return {
      body: await this.storage.get(texture.file.objectKey),
      mimeType: texture.mimeType,
    };
  }

  async getMetadata(id: string, accountId?: number) {
    const texture = await this.prisma.texture.findFirst({
      where: this.#readableTexture(id, accountId),
      select: {
        id: true,
        name: true,
        mimeType: true,
        size: true,
        width: true,
        height: true,
        packId: true,
        kind: true,
        accountId: true,
        deletedAt: true,
        pack: {
          select: { deletedAt: true, isPublished: true, isHidden: true },
        },
      },
    });
    if (!texture) throw new NotFoundException('Texture not found');
    const { accountId: ownerId, deletedAt, pack, ...metadata } = texture;
    return {
      ...metadata,
      isAvailableForNewUse:
        deletedAt === null &&
        pack.deletedAt === null &&
        (ownerId === accountId || (pack.isPublished && !pack.isHidden)),
    };
  }

  async updateKind(
    accountId: number,
    packId: string,
    id: string,
    kind: TextureKind,
  ) {
    const result = await this.prisma.texture.updateMany({
      where: {
        id,
        packId,
        accountId,
        deletedAt: null,
        pack: { deletedAt: null },
      },
      data: { kind },
    });
    if (!result.count) throw new NotFoundException('Texture not found');
    return { id, kind };
  }

  async remove(accountId: number, packId: string, textureId: string) {
    const texture = await this.prisma.texture.findFirst({
      where: {
        id: textureId,
        packId,
        accountId,
        deletedAt: null,
        pack: { deletedAt: null },
      },
      select: { id: true },
    });
    if (!texture) throw new NotFoundException('Texture not found');

    await this.prisma.texture.update({
      where: { id: texture.id },
      data: { deletedAt: new Date() },
    });
    return { id: texture.id };
  }
}
