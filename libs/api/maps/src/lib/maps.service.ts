import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, PrismaMainService } from '@wm/api/database-main';
import { queueSceneBlobCleanup } from './scene-blob-cleanup.service';
import type { MapCoverSize } from './map-cover.service';
import { copyableMapAccess } from './map-copy-access';
import { CreateMapDto, MapCatalogQueryDto, SaveMapDto } from './maps.dto';
import {
  createEmptyMapSceneHeader,
  WorldGenerationConfig,
  worldTextureVariants,
} from '@wm/shared/workshop';

function coverUrl(
  id: number,
  size: MapCoverSize,
  revision: number | null,
  key: string | null,
) {
  return revision !== null && key
    ? `/api/maps/${id}/cover/${size}?revision=${revision}`
    : null;
}

/** Выполняет запросы и операции API карт. */
@Injectable()
export class MapsService {
  constructor(private readonly prisma: PrismaMainService) {}

  /** Проверяет доступность назначенных изображений и формирует JSON для Prisma. */
  async #generationData(
    config: WorldGenerationConfig | undefined,
    accountId: number,
  ) {
    if (!config) return undefined;
    const assignments = Object.entries(config.textures);
    const ids = [
      ...new Set(
        assignments.flatMap(([, selection]) =>
          worldTextureVariants(selection).map((texture) => texture.textureId),
        ),
      ),
    ];
    const textures = await this.prisma.texture.findMany({
      where: {
        id: { in: ids },
        accountId,
        deletedAt: null,
        pack: { deletedAt: null },
      },
      select: { id: true, kind: true },
    });
    const data: Record<string, Prisma.InputJsonValue> = {};
    for (const [role, selection] of assignments) {
      const kind = role === 'water' || role === 'land' ? 'SURFACE' : 'STAMP';
      const variants = worldTextureVariants(selection);
      for (const assignment of variants) {
        if (
          !textures.some(
            (texture) =>
              texture.id === assignment.textureId && texture.kind === kind,
          )
        ) {
          throw new BadRequestException(
            'Назначенная текстура недоступна или имеет неподходящий тип',
          );
        }
      }
      const serialized = variants.map((assignment) => ({
        textureId: assignment.textureId,
        name: assignment.name,
        scale: assignment.scale,
        aspectRatio: assignment.aspectRatio,
      }));
      if (config.version === 2) data[role] = serialized;
      else if (serialized[0]) data[role] = serialized[0];
    }
    return {
      version: config.version,
      algorithmVersion: config.algorithmVersion,
      seed: config.seed,
      width: config.width,
      landPercent: config.landPercent,
      continents: config.continents,
      forestPercent: config.forestPercent,
      ...(config.version === 2
        ? {
            forestDensity: config.forestDensity,
            mountainDensity: config.mountainDensity,
          }
        : {}),
      textures: data,
    };
  }

  async listPublicCatalog(query: MapCatalogQueryDto, accountId?: number) {
    const where = { isPublished: true, isHidden: false };
    const [maps, total] = await this.prisma.$transaction([
      this.prisma.map.findMany({
        where,
        orderBy: { id: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        select: {
          id: true,
          name: true,
          description: true,
          isPublished: true,
          likesCount: true,
          commentsCount: true,
          coverRevision: true,
          coverThumbnailKey: true,
          authorAccount: {
            select: {
              nickname: true,
              userId: true,
            },
          },
          _count: {
            select: {
              likes: { where: { accountId: accountId ?? -1 } },
            },
          },
        },
      }),
      this.prisma.map.count({ where }),
    ]);
    return {
      items: maps.map(
        ({
          authorAccount,
          _count,
          coverRevision,
          coverThumbnailKey,
          ...map
        }) => ({
          ...map,
          thumbnailUrl: coverUrl(
            map.id,
            'thumbnail',
            coverRevision,
            coverThumbnailKey,
          ),
          isLiked: _count.likes > 0,
          author: {
            id: authorAccount.userId,
            nickname: authorAccount.nickname,
          },
        }),
      ),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  getPublicMap(id: number, accountId?: number) {
    return this.#getMapDetails(id, accountId, false);
  }

  /** Показывает неопубликованную или скрытую карту только её владельцу. */
  getMapDetails(id: number, accountId?: number) {
    return this.#getMapDetails(id, accountId, true);
  }

  async #getMapDetails(
    id: number,
    accountId: number | undefined,
    includeOwned: boolean,
  ) {
    const map = await this.prisma.map.findFirst({
      where: {
        id,
        OR: [
          { isPublished: true, isHidden: false },
          ...(includeOwned && accountId !== undefined ? [{ accountId }] : []),
        ],
      },
      select: {
        id: true,
        name: true,
        description: true,
        body: true,
        revision: true,
        isPublished: true,
        isHidden: true,
        isCopy: true,
        accountId: true,
        allowCopy: true,
        likesCount: true,
        commentsCount: true,
        coverRevision: true,
        coverFullKey: true,
        authorAccount: {
          select: {
            nickname: true,
            userId: true,
          },
        },
        _count: {
          select: {
            likes: { where: { accountId: accountId ?? -1 } },
          },
        },
      },
    });
    if (!map) throw new NotFoundException('Published map not found');

    const {
      authorAccount,
      _count,
      coverRevision,
      coverFullKey,
      accountId: ownerId,
      isHidden,
      ...publishedMap
    } = map;
    const isOwner = accountId === ownerId;
    return {
      ...publishedMap,
      isOwner,
      isPublic: map.isPublished && !isHidden,
      canCopy: isOwner || map.allowCopy,
      coverUrl: coverUrl(id, 'full', coverRevision, coverFullKey),
      isLiked: _count.likes > 0,
      author: {
        id: authorAccount.userId,
        nickname: authorAccount.nickname,
      },
    };
  }

  async like(id: number, accountId: number) {
    await this.#assertPublished(id);
    const result = await this.prisma.$transaction(async (transaction) => {
      const created = await transaction.mapLike.createMany({
        data: { accountId, mapId: id },
        skipDuplicates: true,
      });
      if (created.count > 0) {
        await transaction.map.update({
          where: { id },
          data: { likesCount: { increment: 1 } },
        });
      }
      return transaction.map.findUniqueOrThrow({
        where: { id },
        select: { likesCount: true },
      });
    });
    return { isLiked: true, likesCount: result.likesCount };
  }

  async unlike(id: number, accountId: number) {
    const result = await this.prisma.$transaction(async (transaction) => {
      const removed = await transaction.mapLike.deleteMany({
        where: { accountId, mapId: id },
      });
      if (removed.count > 0) {
        await transaction.map.updateMany({
          where: { id, likesCount: { gt: 0 } },
          data: { likesCount: { decrement: 1 } },
        });
      }
      return transaction.map.findUnique({
        where: { id },
        select: { likesCount: true },
      });
    });
    if (!result) throw new NotFoundException('Map not found');
    return { isLiked: false, likesCount: result.likesCount };
  }

  /** Создаёт черновик и сразу фиксирует признак копии, если указан доступный источник. */
  async create(accountId: number, dto: CreateMapDto) {
    if (dto.body)
      throw new BadRequestException('Map scene is saved separately');
    if (dto.sourceMapId != null) {
      const source = await this.prisma.map.findFirst({
        where: {
          id: dto.sourceMapId,
          ...copyableMapAccess(accountId),
        },
        select: { id: true },
      });
      if (!source) throw new NotFoundException('Source map not found');
    }

    const generationConfig = await this.#generationData(
      dto.generationConfig,
      accountId,
    );
    return this.prisma.map.create({
      data: {
        generationConfig,
        isCopy: dto.sourceMapId != null,
        name: dto.name,
        description: dto.description,
        body: JSON.stringify(createEmptyMapSceneHeader()),
        accountId,
        sceneContainers: {
          create: {
            id: 'map-root',
            parentId: null,
            kind: 'layer',
            name: 'Карта',
            visible: true,
            locked: false,
            orderKey: 0,
          },
        },
      },
      select: {
        id: true,
        name: true,
        description: true,
        isPublished: true,
        isCopy: true,
        likesCount: true,
        commentsCount: true,
      },
    });
  }

  async update(id: number, accountId: number, dto: SaveMapDto) {
    if (dto.body)
      throw new BadRequestException('Map scene is saved separately');
    const generationConfig = await this.#generationData(
      dto.generationConfig,
      accountId,
    );
    const result = await this.prisma.map.updateMany({
      where: { id, accountId },
      data: { name: dto.name, description: dto.description, generationConfig },
    });
    if (result.count === 0) throw new NotFoundException('Map not found');
    return this.prisma.map.findUniqueOrThrow({
      where: { id },
      select: {
        id: true,
        name: true,
        description: true,
        isPublished: true,
        isCopy: true,
        likesCount: true,
        commentsCount: true,
      },
    });
  }

  async getOwned(id: number, accountId: number) {
    const map = await this.prisma.map.findFirst({
      where: { id, accountId },
      select: {
        generationConfig: true,
        id: true,
        name: true,
        description: true,
        body: true,
        revision: true,
        isPublished: true,
        isCopy: true,
        likesCount: true,
        commentsCount: true,
      },
    });
    if (!map) throw new NotFoundException('Map not found');
    return map;
  }

  async listMine(accountId: number) {
    const maps = await this.prisma.map.findMany({
      where: { accountId },
      orderBy: { id: 'desc' },
      select: {
        id: true,
        name: true,
        description: true,
        isPublished: true,
        isCopy: true,
        coverRevision: true,
        coverThumbnailKey: true,
        likesCount: true,
        commentsCount: true,
      },
    });
    return maps.map(({ coverRevision, coverThumbnailKey, ...map }) => ({
      ...map,
      thumbnailUrl: coverUrl(
        map.id,
        'thumbnail',
        coverRevision,
        coverThumbnailKey,
      ),
    }));
  }

  async listPublicByAuthor(authorUserId: number, accountId?: number) {
    const maps = await this.prisma.map.findMany({
      where: {
        isPublished: true,
        isHidden: false,
        authorAccount: { userId: authorUserId },
      },
      orderBy: { id: 'desc' },
      select: {
        id: true,
        name: true,
        description: true,
        isPublished: true,
        likesCount: true,
        commentsCount: true,
        coverRevision: true,
        coverThumbnailKey: true,
        _count: {
          select: {
            likes: { where: { accountId: accountId ?? -1 } },
          },
        },
      },
    });
    return maps.map(({ _count, coverRevision, coverThumbnailKey, ...map }) => ({
      ...map,
      thumbnailUrl: coverUrl(
        map.id,
        'thumbnail',
        coverRevision,
        coverThumbnailKey,
      ),
      isLiked: _count.likes > 0,
    }));
  }

  /** Изменяет публикацию собственной карты. Копии можно только снять с публикации. */
  async updatePublication(id: number, accountId: number, isPublished: boolean) {
    const result = await this.prisma.map.updateMany({
      where: { id, accountId, ...(isPublished ? { isCopy: false } : {}) },
      data: { isPublished },
    });
    if (result.count === 0) {
      if (
        isPublished &&
        (await this.prisma.map.findFirst({
          where: { id, accountId, isCopy: true },
          select: { id: true },
        }))
      ) {
        throw new BadRequestException('Копию карты нельзя опубликовать');
      }

      throw new NotFoundException('Map not found');
    }
    return { id, isPublished };
  }

  /** Изменяет настройки карты только по запросу её владельца. */
  async updateSettings(id: number, accountId: number, allowCopy: boolean) {
    const updated = await this.prisma.map.updateMany({
      where: { id, accountId },
      data: { allowCopy },
    });
    if (!updated.count) throw new NotFoundException('Map not found');
    return { id, allowCopy };
  }

  async removeOwned(id: number, accountId: number) {
    const map = await this.prisma.map.findFirst({
      where: { id, accountId },
      select: {
        id: true,
        overviewKey: true,
        coverThumbnailKey: true,
        coverFullKey: true,
      },
    });
    if (!map) throw new NotFoundException('Map not found');

    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        INSERT INTO "map_scene_blob_cleanup" ("object_key", "not_before")
        SELECT "object_key", NOW() + INTERVAL '5 minutes' FROM "map_scene_tiles"
        WHERE "map_id" = ${id} AND "object_key" IS NOT NULL
        UNION SELECT t."object_key", NOW() + INTERVAL '5 minutes'
        FROM "map_scene_commit_tiles" t JOIN "map_scene_commits" c ON c."id" = t."commit_id"
        WHERE c."map_id" = ${id} AND t."object_key" IS NOT NULL
        ON CONFLICT ("object_key") DO NOTHING`;
      await queueSceneBlobCleanup(
        tx,
        [map.overviewKey, map.coverThumbnailKey, map.coverFullKey].filter(
          (key): key is string => key !== null,
        ),
      );
      await tx.mapComment.deleteMany({ where: { mapId: id } });
      await tx.map.delete({ where: { id } });
    });
    return { id };
  }

  async #assertPublished(id: number) {
    const map = await this.prisma.map.findFirst({
      where: { id, isPublished: true, isHidden: false },
      select: { id: true },
    });
    if (!map) throw new NotFoundException('Published map not found');
  }
}
