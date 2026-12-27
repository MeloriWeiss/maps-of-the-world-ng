import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { Prisma, PrismaMainService } from '@wm/api/database-main';
import { OBJECT_STORAGE, ObjectStorage } from '@wm/api/shared';
import {
  isMapSceneHeaderV4,
  mapChunkSize,
  mapOverviewLevel,
} from '@wm/shared/workshop';
import { randomUUID } from 'node:crypto';
import { encodeMapCovers, renderMapCover } from './map-cover-renderer';
import { queueSceneBlobCleanup } from './scene-blob-cleanup.service';

export type MapCoverSize = 'thumbnail' | 'full';

interface MapCoverCandidate {
  id: number;
  revision: number;
  body: string;
  overviewKey: string | null;
  coverRevision: number | null;
  coverThumbnailKey: string | null;
  coverFullKey: string | null;
}

const refreshIntervalMs = 15_000;
const mapsPerRefresh = 4;
const maxCoverTiles = 100;

/** Готовит обложки опубликованных ревизий из сохранённых изображений сцены. */
@Injectable()
export class MapCoverService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  readonly #logger = new Logger(MapCoverService.name);
  #timer: ReturnType<typeof setInterval> | undefined;
  #running = false;
  #cursor = 0;

  constructor(
    private readonly prisma: PrismaMainService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
  ) {}

  onApplicationBootstrap() {
    this.#timer = setInterval(() => {
      void this.refresh().catch(() =>
        this.#logger.warn('Map covers refresh failed'),
      );
    }, refreshIntervalMs);
    this.#timer.unref();
  }

  onModuleDestroy() {
    if (this.#timer) clearInterval(this.#timer);
  }

  /** Отдаёт обложку публичной карты или карты текущего владельца. */
  async read(
    mapId: number,
    size: MapCoverSize,
    revision: number,
    accountId?: number,
  ) {
    const map = await this.prisma.map.findFirst({
      where: {
        id: mapId,
        coverRevision: revision,
        OR: [
          { isPublished: true, isHidden: false },
          ...(accountId !== undefined ? [{ accountId }] : []),
        ],
      },
      select: { coverThumbnailKey: true, coverFullKey: true },
    });
    const key =
      size === 'thumbnail' ? map?.coverThumbnailKey : map?.coverFullKey;
    if (!key) throw new NotFoundException('Map cover not found');
    return this.storage.get(key);
  }

  /** Обрабатывает ограниченную порцию карт, включая ранее опубликованные. */
  async refresh() {
    if (this.#running) return;
    this.#running = true;
    try {
      const maps = await this.prisma.$queryRaw<MapCoverCandidate[]>(Prisma.sql`
        SELECT map.id, map.revision, map.body,
               map.overview_key AS "overviewKey",
               map.cover_revision AS "coverRevision",
               map.cover_thumbnail_key AS "coverThumbnailKey",
               map.cover_full_key AS "coverFullKey"
        FROM maps AS map
        WHERE map.id > ${this.#cursor}
          AND map.is_published AND NOT map.is_hidden
          AND map.cover_revision IS DISTINCT FROM map.revision
          AND (map.overview_key IS NOT NULL OR EXISTS (
            SELECT 1 FROM map_scene_tiles AS tile
            WHERE tile.map_id = map.id AND tile.object_key IS NOT NULL
          ))
        ORDER BY map.id
        LIMIT ${mapsPerRefresh}
      `);
      for (const map of maps) {
        this.#cursor = map.id;
        try {
          const image = await this.#loadOverview(
            map.id,
            map.body,
            map.overviewKey,
          );
          if (!image) continue;

          const covers = await encodeMapCovers(image);
          const prefix = `maps/${map.id}/covers/${map.revision}-${randomUUID()}`;
          const coverThumbnailKey = `${prefix}-thumbnail.webp`;
          const coverFullKey = `${prefix}-full.webp`;
          const newKeys = [coverThumbnailKey, coverFullKey];
          await this.prisma.$transaction((tx) =>
            queueSceneBlobCleanup(tx, newKeys),
          );
          await this.storage.put({
            key: coverThumbnailKey,
            body: covers.thumbnail,
            contentType: 'image/webp',
          });
          await this.storage.put({
            key: coverFullKey,
            body: covers.full,
            contentType: 'image/webp',
          });
          await this.prisma.$transaction(async (tx) => {
            const updated = await tx.map.updateMany({
              where: {
                id: map.id,
                revision: map.revision,
                coverRevision: map.coverRevision,
                isPublished: true,
                isHidden: false,
              },
              data: {
                coverRevision: map.revision,
                coverThumbnailKey,
                coverFullKey,
              },
            });
            if (!updated.count) return;
            await tx.mapSceneBlobCleanup.deleteMany({
              where: { objectKey: { in: newKeys } },
            });
            const previousKeys = [
              map.coverThumbnailKey,
              map.coverFullKey,
            ].filter((key): key is string => key !== null);
            await queueSceneBlobCleanup(tx, previousKeys);
          });
        } catch (error) {
          this.#logger.warn(
            `Could not build covers for map ${map.id}: ${String(error)}`,
          );
        }
      }
      if (maps.length < mapsPerRefresh) this.#cursor = 0;
    } finally {
      this.#running = false;
    }
  }

  /** Выбирает обзорный уровень с запасом детализации и ограничивает число тайлов. */
  async #loadOverview(mapId: number, body: string, overviewKey: string | null) {
    const header: unknown = JSON.parse(body);
    if (isMapSceneHeaderV4(header)) {
      const minLevel = Math.max(
        header.previewMinLevel ?? 0,
        mapOverviewLevel(header.bounds) - 1,
      );
      const tileLevel = await this.prisma.mapSceneTile.findFirst({
        where: { mapId, level: { gte: minLevel }, objectKey: { not: null } },
        orderBy: { level: 'asc' },
        select: { level: true },
      });
      if (tileLevel) {
        const { level } = tileLevel;
        const tileSize = mapChunkSize * 2 ** level;
        const { x, y, width, height } = header.bounds;
        const tiles = await this.prisma.mapSceneTile.findMany({
          where: {
            mapId,
            level,
            x: {
              gte: Math.floor(x / tileSize),
              lt: Math.ceil((x + width) / tileSize),
            },
            y: {
              gte: Math.floor(y / tileSize),
              lt: Math.ceil((y + height) / tileSize),
            },
            objectKey: { not: null },
          },
          select: { x: true, y: true, objectKey: true },
          take: maxCoverTiles + 1,
        });
        if (tiles.length > maxCoverTiles)
          throw new Error('Map cover exceeds tile limit');
        if (tiles.length) {
          const images = [];
          for (const tile of tiles) {
            if (!tile.objectKey) continue;
            images.push({
              x: tile.x,
              y: tile.y,
              level,
              body: await this.storage.get(tile.objectKey),
            });
          }
          return renderMapCover(header.bounds, images);
        }
      }
    }
    return overviewKey ? this.storage.get(overviewKey) : null;
  }
}
