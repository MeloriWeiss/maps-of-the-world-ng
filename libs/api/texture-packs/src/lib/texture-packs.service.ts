import type { PublicTexturePack } from './interfaces/public-texture-pack';
import {
  textureSelect,
  publicTexturePackSelect,
} from './utils/texture-pack.select';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, PrismaMainService } from '@wm/api/database-main';
import {
  CreateTexturePackDto,
  TexturePackCatalogQueryDto,
  TexturePageQueryDto,
  UpdateTexturePackDto,
} from './texture-pack.dto';
import { UploadedTextureFile } from './texture-file.interface';
import { TextureKind } from '@wm/shared/workshop';
import { TexturesService } from './textures.service';
import { lockTextureFile, lockTexturePacks } from './utils/texture-locks';

/** Выполняет операции с наборами текстур и их публикацией. */
@Injectable()
export class TexturePacksService {
  constructor(
    private readonly prisma: PrismaMainService,
    private readonly textures: TexturesService,
  ) {}

  async listMine(accountId: number) {
    const packs = await this.prisma.texturePack.findMany({
      where: { accountId, deletedAt: null },
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true,
        name: true,
        description: true,
        isPublished: true,
        publishedAt: true,
        createdAt: true,
        updatedAt: true,
        likesCount: true,
        _count: { select: { textures: { where: { deletedAt: null } } } },
        textures: {
          where: { deletedAt: null },
          orderBy: { createdAt: 'desc' },
          take: 8,
          select: textureSelect,
        },
      },
    });
    return packs.map(({ textures, ...pack }) => ({
      ...pack,
      previewTextures: textures,
    }));
  }

  async listPublicCatalog(
    query: TexturePackCatalogQueryDto,
    accountId?: number,
  ) {
    const where = { isPublished: true, isHidden: false, deletedAt: null };
    const [packs, total] = await this.prisma.$transaction([
      this.#findPublic(where, accountId, {
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.texturePack.count({ where }),
    ]);
    return {
      items: this.#toPublicPacks(packs),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  listPublicByAuthor(authorUserId: number, accountId?: number) {
    return this.#listPublic(authorUserId, accountId);
  }

  async #listPublic(authorUserId?: number, accountId?: number) {
    if (authorUserId !== undefined && !Number.isInteger(authorUserId)) {
      throw new BadRequestException('Invalid author identifier');
    }
    const packs = await this.#findPublic(
      {
        isPublished: true,
        isHidden: false,
        deletedAt: null,
        ...(authorUserId === undefined
          ? {}
          : { owner: { userId: authorUserId } }),
      },
      accountId,
    );
    return this.#toPublicPacks(packs);
  }

  #findPublic(
    where: Prisma.TexturePackWhereInput,
    accountId?: number,
    pagination: { skip: number; take: number } = { skip: 0, take: 50 },
  ) {
    return this.prisma.texturePack.findMany({
      where,
      orderBy: { publishedAt: 'desc' },
      ...pagination,
      select: publicTexturePackSelect(accountId),
    });
  }

  #toPublicPacks(packs: PublicTexturePack[]) {
    return packs.map(({ textures, owner, _count, ...pack }) => ({
      ...pack,
      isLiked: _count.likes > 0,
      _count: { textures: _count.textures },
      author: {
        id: owner.userId,
        nickname: owner.nickname,
      },
      previewTextures: textures,
    }));
  }

  async getOwned(accountId: number, id: string) {
    const pack = await this.prisma.texturePack.findFirst({
      where: { id, accountId, deletedAt: null },
      select: {
        id: true,
        name: true,
        description: true,
        isPublished: true,
        publishedAt: true,
        createdAt: true,
        updatedAt: true,
        likesCount: true,
        _count: { select: { textures: { where: { deletedAt: null } } } },
      },
    });
    if (!pack) throw new NotFoundException('Texture pack not found');
    return pack;
  }

  async getPublicPack(id: string, accountId?: number) {
    const pack = await this.prisma.texturePack.findFirst({
      where: { id, isPublished: true, isHidden: false, deletedAt: null },
      select: {
        id: true,
        name: true,
        description: true,
        isPublished: true,
        publishedAt: true,
        createdAt: true,
        updatedAt: true,
        likesCount: true,
        _count: {
          select: {
            textures: { where: { deletedAt: null } },
            likes: { where: { accountId: accountId ?? -1 } },
          },
        },
        owner: {
          select: {
            nickname: true,
            userId: true,
          },
        },
      },
    });
    if (!pack) throw new NotFoundException('Published texture pack not found');

    const { owner, _count, ...publishedPack } = pack;
    return {
      ...publishedPack,
      isLiked: _count.likes > 0,
      _count: { textures: _count.textures },
      author: {
        id: owner.userId,
        nickname: owner.nickname,
      },
    };
  }

  async like(accountId: number, id: string) {
    await this.#assertPublished(id);
    const result = await this.prisma.$transaction(async (transaction) => {
      const created = await transaction.texturePackLike.createMany({
        data: { accountId, texturePackId: id },
        skipDuplicates: true,
      });
      if (created.count > 0) {
        await transaction.texturePack.update({
          where: { id },
          data: { likesCount: { increment: 1 } },
        });
      }
      return transaction.texturePack.findUniqueOrThrow({
        where: { id },
        select: { likesCount: true },
      });
    });
    return { isLiked: true, likesCount: result.likesCount };
  }

  async unlike(accountId: number, id: string) {
    const result = await this.prisma.$transaction(async (transaction) => {
      const removed = await transaction.texturePackLike.deleteMany({
        where: { accountId, texturePackId: id },
      });
      if (removed.count > 0) {
        await transaction.texturePack.updateMany({
          where: { id, likesCount: { gt: 0 } },
          data: { likesCount: { decrement: 1 } },
        });
      }
      return transaction.texturePack.findUnique({
        where: { id },
        select: { likesCount: true },
      });
    });
    if (!result) throw new NotFoundException('Texture pack not found');
    return { isLiked: false, likesCount: result.likesCount };
  }

  async update(accountId: number, id: string, dto: UpdateTexturePackDto) {
    await this.#assertOwner(accountId, id);
    const name = dto.name?.trim();
    if (dto.name !== undefined && !name) {
      throw new BadRequestException('Texture pack name is required');
    }

    return this.prisma.texturePack.update({
      where: { id },
      data: {
        ...(name === undefined ? {} : { name }),
        ...(dto.description === undefined
          ? {}
          : { description: dto.description.trim() || null }),
      },
      select: {
        id: true,
        name: true,
        description: true,
        isPublished: true,
        publishedAt: true,
        createdAt: true,
        updatedAt: true,
        likesCount: true,
        _count: { select: { textures: { where: { deletedAt: null } } } },
      },
    });
  }

  async listOwnedTextures(
    accountId: number,
    packId: string,
    query: TexturePageQueryDto,
  ) {
    await this.#assertOwner(accountId, packId);
    const skip = (query.page - 1) * query.pageSize;
    const [items, total] = await this.prisma.$transaction([
      this.prisma.texture.findMany({
        where: { packId, accountId, kind: query.kind, deletedAt: null },
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.pageSize,
        select: textureSelect,
      }),
      this.prisma.texture.count({
        where: { packId, accountId, kind: query.kind, deletedAt: null },
      }),
    ]);
    return {
      items,
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async listPublicTextures(packId: string, query: TexturePageQueryDto) {
    const pack = await this.prisma.texturePack.findFirst({
      where: {
        id: packId,
        isPublished: true,
        isHidden: false,
        deletedAt: null,
      },
      select: { id: true },
    });
    if (!pack) throw new NotFoundException('Published texture pack not found');

    const skip = (query.page - 1) * query.pageSize;
    const [items, total] = await this.prisma.$transaction([
      this.prisma.texture.findMany({
        where: { packId, kind: query.kind, deletedAt: null },
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.pageSize,
        select: textureSelect,
      }),
      this.prisma.texture.count({
        where: { packId, kind: query.kind, deletedAt: null },
      }),
    ]);
    return {
      items,
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  create(accountId: number, dto: CreateTexturePackDto) {
    const name = dto.name.trim();
    if (!name) throw new BadRequestException('Texture pack name is required');

    return this.prisma.texturePack.create({
      data: {
        accountId,
        name,
        description: dto.description?.trim() || null,
      },
      select: {
        id: true,
        name: true,
        description: true,
        createdAt: true,
        updatedAt: true,
        isPublished: true,
        publishedAt: true,
      },
    });
  }

  async updatePublication(
    accountId: number,
    packId: string,
    isPublished: boolean,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await lockTexturePacks(tx, [packId]);
      const pack = await tx.texturePack.findFirst({
        where: { id: packId, accountId, deletedAt: null },
        select: {
          id: true,
          _count: { select: { textures: { where: { deletedAt: null } } } },
        },
      });
      if (!pack) throw new NotFoundException('Texture pack not found');
      if (isPublished && pack._count.textures === 0) {
        throw new BadRequestException(
          'An empty texture pack cannot be published',
        );
      }
      if (isPublished) {
        const copies = await tx.texture.findMany({
          where: {
            packId,
            deletedAt: null,
            OR: [
              { isCopy: true },
              { file: { publicationOwnerId: { not: accountId } } },
              { file: { publicationOwnerId: null } },
            ],
          },
          select: { name: true },
          take: 5,
        });
        if (copies.length)
          throw new BadRequestException(
            `Набор содержит сохранённые чужие текстуры и не может быть опубликован: ${copies.map((texture) => texture.name).join(', ')}`,
          );
      }
      return tx.texturePack.update({
        where: { id: packId },
        data: {
          isPublished,
          publishedAt: isPublished ? new Date() : null,
        },
        select: {
          id: true,
          isPublished: true,
          publishedAt: true,
        },
      });
    });
  }

  /**
   * Добавляет публичный оригинал в личный неопубликованный набор.
   * Запись принадлежит получателю; файл и право публикации остаются общими.
   * Повторное добавление того же файла в этот набор возвращает существующую запись.
   */
  async addCopy(accountId: number, packId: string, sourceTextureId: string) {
    const hint = await this.prisma.texture.findUnique({
      where: { id: sourceTextureId },
      select: { packId: true },
    });
    if (!hint)
      throw new NotFoundException('Опубликованная текстура не найдена');
    return this.prisma.$transaction(async (tx) => {
      await lockTexturePacks(tx, [packId, hint.packId]);
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM textures WHERE id = ${sourceTextureId} FOR SHARE`,
      );
      const destination = await tx.texturePack.findFirst({
        where: { id: packId, accountId, deletedAt: null, isHidden: false },
      });
      if (!destination) throw new NotFoundException('Личный набор не найден');
      if (destination.isPublished)
        throw new BadRequestException(
          'Сохранённые текстуры можно добавлять только в неопубликованный набор',
        );
      const source = await tx.texture.findFirst({
        where: {
          id: sourceTextureId,
          packId: hint.packId,
          isCopy: false,
          deletedAt: null,
          pack: { isPublished: true, isHidden: false, deletedAt: null },
        },
      });
      if (!source)
        throw new NotFoundException(
          'Опубликованная оригинальная текстура недоступна',
        );
      await lockTextureFile(tx, source.fileId);
      const existing = await tx.texture.findFirst({
        where: { packId, accountId, fileId: source.fileId, deletedAt: null },
        select: textureSelect,
      });
      if (existing) return { ...existing, alreadyExists: true };
      const texture = await tx.texture.create({
        data: {
          name: source.name,
          kind: source.kind,
          accountId,
          packId,
          fileId: source.fileId,
          objectKey: source.objectKey,
          isCopy: true,
          sourceTextureId: source.id,
          mimeType: source.mimeType,
          size: source.size,
          width: source.width,
          height: source.height,
        },
        select: textureSelect,
      });
      return { ...texture, alreadyExists: false };
    });
  }

  /**
   * Сохраняет все активные оригиналы публичного пака в личный неопубликованный набор.
   *
   * Блокировки защищают от снятия источника с публикации и изменения получателя.
   * Общие файлы не копируются; повторная операция пропускает уже сохранённые файлы.
   * Новые записи всегда помечаются копиями и проверяются существующим запретом публикации.
   */
  async addPackCopy(accountId: number, packId: string, sourcePackId: string) {
    return this.prisma.$transaction(
      async (tx) => {
        await lockTexturePacks(tx, [packId, sourcePackId]);
        const destination = await tx.texturePack.findFirst({
          where: { id: packId, accountId, deletedAt: null, isHidden: false },
        });
        if (!destination) throw new NotFoundException('Личный набор не найден');
        if (destination.isPublished)
          throw new BadRequestException(
            'Сохранённые текстуры можно добавлять только в неопубликованный набор',
          );
        const source = await tx.texturePack.findFirst({
          where: {
            id: sourcePackId,
            isPublished: true,
            isHidden: false,
            deletedAt: null,
          },
          select: { id: true },
        });
        if (!source)
          throw new NotFoundException('Опубликованный набор недоступен');

        await tx.$queryRaw(
          Prisma.sql`SELECT id FROM textures WHERE pack_id = ${sourcePackId} AND deleted_at IS NULL ORDER BY id FOR SHARE`,
        );
        const originals = await tx.texture.findMany({
          where: { packId: sourcePackId, deletedAt: null },
          orderBy: { id: 'asc' },
        });
        if (originals.some((texture) => texture.isCopy))
          throw new BadRequestException(
            'Набор содержит сохранённые чужие текстуры',
          );
        if (!originals.length)
          throw new BadRequestException('Набор не содержит текстур');
        const fileIds = [
          ...new Set(originals.map((texture) => texture.fileId)),
        ].sort();
        await tx.$queryRaw(
          Prisma.sql`SELECT id FROM texture_files WHERE id IN (${Prisma.join(fileIds)}) ORDER BY id FOR UPDATE`,
        );
        const existing = await tx.texture.findMany({
          where: {
            packId,
            accountId,
            deletedAt: null,
            fileId: { in: fileIds },
          },
          select: { fileId: true },
        });
        const known = new Set(existing.map((texture) => texture.fileId));
        const copies: Prisma.TextureCreateManyInput[] = [];
        for (const texture of originals) {
          if (known.has(texture.fileId)) continue;
          known.add(texture.fileId);
          copies.push({
            accountId,
            packId,
            name: texture.name,
            kind: texture.kind,
            fileId: texture.fileId,
            objectKey: texture.objectKey,
            isCopy: true,
            sourceTextureId: texture.id,
            mimeType: texture.mimeType,
            size: texture.size,
            width: texture.width,
            height: texture.height,
          });
        }
        const batchSize = 500;
        for (let offset = 0; offset < copies.length; offset += batchSize)
          await tx.texture.createMany({
            data: copies.slice(offset, offset + batchSize),
          });
        return {
          packId,
          added: copies.length,
          skipped: originals.length - copies.length,
        };
      },
      { timeout: 30_000 },
    );
  }

  async upload(
    accountId: number,
    packId: string,
    files: UploadedTextureFile[],
    kind: TextureKind = 'SURFACE',
  ) {
    if (files.length === 0) {
      throw new BadRequestException('At least one texture file is required');
    }
    await this.#assertOwner(accountId, packId);
    for (const file of files) this.textures.validateFile(file);

    const uploaded = [];
    for (const file of files) {
      uploaded.push(
        await this.textures.upload(
          accountId,
          this.#nameFromFile(file.originalname),
          file,
          packId,
          kind,
        ),
      );
    }
    return uploaded;
  }

  updateTextureKind(
    accountId: number,
    packId: string,
    id: string,
    kind: TextureKind,
  ) {
    return this.textures.updateKind(accountId, packId, id, kind);
  }

  async removeOwnedTexture(
    accountId: number,
    packId: string,
    textureId: string,
  ) {
    const result = await this.textures.remove(accountId, packId, textureId);
    const texturesCount = await this.prisma.texture.count({
      where: { packId, accountId, deletedAt: null },
    });
    if (texturesCount === 0) {
      await this.prisma.texturePack.update({
        where: { id: packId },
        data: { isPublished: false, publishedAt: null },
      });
    }
    return result;
  }

  async removeOwned(accountId: number, packId: string) {
    await this.#assertOwner(accountId, packId);
    const deletedAt = new Date();
    await this.prisma.$transaction([
      this.prisma.texturePack.update({
        where: { id: packId },
        data: {
          deletedAt,
          isPublished: false,
          publishedAt: null,
        },
      }),
      this.prisma.texture.updateMany({
        where: { packId, accountId, deletedAt: null },
        data: { deletedAt },
      }),
    ]);
    return { id: packId };
  }

  async #assertOwner(accountId: number, packId: string) {
    const pack = await this.prisma.texturePack.findFirst({
      where: { id: packId, accountId, deletedAt: null },
      select: { id: true },
    });
    if (!pack) throw new NotFoundException('Texture pack not found');
  }

  async #assertPublished(packId: string) {
    const pack = await this.prisma.texturePack.findFirst({
      where: {
        id: packId,
        isPublished: true,
        isHidden: false,
        deletedAt: null,
      },
      select: { id: true },
    });
    if (!pack) throw new NotFoundException('Published texture pack not found');
  }

  #nameFromFile(fileName: string): string {
    const withoutExtension = fileName.replace(/\.[^.]+$/, '').trim();
    return (withoutExtension || 'Texture').slice(0, 120);
  }
}
