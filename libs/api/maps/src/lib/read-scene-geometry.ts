import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@wm/api/database-main';
import {
  isMapChunkBody,
  mapCellOf,
  mapGeometryZoomBand,
} from '@wm/shared/workshop';
import type { SceneGeometryQueryDto } from './map-scene-v4.dto';
import type {
  SceneGeometryContainer,
  SceneGeometryPacket,
} from './interfaces/scene-geometry';

const geometryPacketParts = 4096;
const geometryPacketBytes = 4 * 1024 * 1024;
const geometryPacketPages = 128;

/** Проверяет ограниченный список уже удерживаемых клиентом частей текущей ревизии. */
function knownGeometryParts(raw: string | undefined): string[] {
  if (raw === undefined) return [];
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new BadRequestException('Invalid known geometry parts');
  }
  if (
    !Array.isArray(value) ||
    value.length > 64 ||
    !value.every(
      (id: unknown): id is string =>
        typeof id === 'string' && id.length > 0 && id.length <= 100,
    )
  )
    throw new BadRequestException('Invalid known geometry parts');
  return value;
}

/**
 * Читает готовый индекс чанков и масштаба, затем разбирает только выбранные страницы.
 * Геометрия не дублируется в индексе. Родительские пути входят в тот же HTTP-пакет.
 * Вызывается внутри транзакции после проверки доступа и ревизии карты.
 */
export async function readSceneGeometry(
  tx: Prisma.TransactionClient,
  mapId: number,
  query: SceneGeometryQueryDto,
) {
  const band = mapGeometryZoomBand(query.zoom);
  const knownParts = knownGeometryParts(query.knownParts);
  const [packet] = await tx.$queryRaw<SceneGeometryPacket[]>`
    WITH candidates AS MATERIALIZED (
      SELECT part.* FROM "map_scene_object_parts" part
      WHERE part."map_id" = ${mapId}
        AND int4range(part."min_cell_x", part."max_cell_x", '[]') &&
          int4range(${mapCellOf(query.x)}::integer, ${mapCellOf(query.x + query.width)}::integer, '[]')
        AND int4range(part."min_cell_y", part."max_cell_y", '[]') &&
          int4range(${mapCellOf(query.y)}::integer, ${mapCellOf(query.y + query.height)}::integer, '[]')
        AND part."min_x" < ${query.x + query.width} AND part."max_x" >= ${query.x}
        AND part."min_y" < ${query.y + query.height} AND part."max_y" >= ${query.y}
        AND part."min_render_zoom" <= ${band.max}
        AND (part."max_render_zoom" IS NULL OR part."max_render_zoom" >= ${band.min})
        AND part."part_id" COLLATE "C" > ${query.cursor ?? ''} COLLATE "C"
        AND NOT (part."part_id" = ANY(${knownParts}::text[]))
      ORDER BY part."part_id" COLLATE "C" LIMIT ${geometryPacketParts + 1}
    ), ranked AS (
      SELECT *, row_number() OVER (
        PARTITION BY "cell_x", "cell_y", "page_id" ORDER BY "part_id" COLLATE "C"
      ) AS page_position FROM candidates
    ), budgeted AS (
      SELECT *, sum(greatest("body_bytes", 1)) OVER (ORDER BY "part_id" COLLATE "C") AS total_bytes,
        sum(CASE WHEN page_position = 1 THEN 1 ELSE 0 END)
          OVER (ORDER BY "part_id" COLLATE "C") AS total_pages
      FROM ranked
    ), selected AS MATERIALIZED (
      SELECT * FROM budgeted WHERE total_bytes <= ${geometryPacketBytes}
        AND total_pages <= ${geometryPacketPages}
      ORDER BY "part_id" COLLATE "C" LIMIT ${geometryPacketParts}
    ), pages AS MATERIALIZED (
      SELECT page.* FROM "map_scene_pages" page
      JOIN (SELECT DISTINCT "cell_x", "cell_y", "page_id" FROM selected) key
        USING ("cell_x", "cell_y", "page_id")
      WHERE page."map_id" = ${mapId}
    ), records AS MATERIALIZED (
      SELECT part."part_id", page."cell_x", page."cell_y", page."page_id",
        page."min_x", page."min_y", page."max_x", page."max_y", record.value
      FROM pages page CROSS JOIN LATERAL json_array_elements(page."body"::json) record(value)
      JOIN selected part ON part."part_id" = record.value #>> '{shape,id}'
        AND part."cell_x" = page."cell_x" AND part."cell_y" = page."cell_y"
        AND part."page_id" = page."page_id"
    ), sized AS (
      SELECT *, sum(octet_length(value::text)) OVER (ORDER BY "part_id" COLLATE "C") AS bytes
      FROM records
    ), limited AS MATERIALIZED (
      SELECT * FROM sized WHERE bytes <= ${geometryPacketBytes}
    )
    SELECT COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'page', jsonb_build_object('cellX', "cell_x", 'cellY', "cell_y", 'pageId', "page_id",
        'bounds', jsonb_build_object('x', "min_x", 'y', "min_y",
          'width', "max_x" - "min_x", 'height', "max_y" - "min_y")),
      'record', value::text) ORDER BY "part_id" COLLATE "C") FROM limited), '[]'::jsonb) AS items,
      CASE WHEN (SELECT count(*) FROM limited) < (SELECT count(*) FROM selected)
        OR (SELECT count(*) FROM candidates) > (SELECT count(*) FROM selected)
        THEN (SELECT "part_id" FROM limited ORDER BY "part_id" COLLATE "C" DESC LIMIT 1)
        ELSE NULL END AS "nextCursor",
      (SELECT count(*)::integer FROM selected) AS "candidateCount",
      (SELECT count(*)::integer FROM records) AS "recordCount"
  `;
  if (
    !packet ||
    packet.recordCount !== packet.candidateCount ||
    (packet.candidateCount > 0 && packet.items.length === 0)
  )
    throw new BadRequestException('Scene geometry index is inconsistent');

  const records: unknown[] = packet.items.map((item) =>
    JSON.parse(item.record),
  );
  if (!isMapChunkBody(records))
    throw new BadRequestException('Invalid scene geometry');
  const parentIds = [...new Set(records.map((record) => record.parentId))];
  const containers = parentIds.length
    ? await tx.$queryRaw<SceneGeometryContainer[]>`
        WITH RECURSIVE parents AS (
          SELECT * FROM "map_scene_containers" WHERE "map_id" = ${mapId} AND "id" = ANY(${parentIds}::text[])
          UNION
          SELECT parent.* FROM "map_scene_containers" parent
          JOIN parents child ON child."parent_id" = parent."id" AND child."map_id" = parent."map_id"
        )
        SELECT "id", "parent_id" AS "parentId", "kind", "name", "visible", "locked",
          "order_key" AS "orderKey", "child_index" AS "childIndex" FROM parents
      `
    : [];

  return {
    items: packet.items,
    containers,
    nextCursor: packet.nextCursor,
    zoomBucket: band.bucket,
  };
}
