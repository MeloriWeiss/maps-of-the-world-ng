import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { ConfigService } from '@nestjs/config';
import { Prisma, PrismaMainService } from '@wm/api/database-main';
import { MapChunkShapeRecord } from '@wm/shared/workshop';
import { SceneGeometryQueryDto } from './map-scene-v4.dto';
import { readSceneGeometry } from './read-scene-geometry';

const describeDatabase =
  process.env['WORKSHOP_GEOMETRY_DATABASE_TESTS'] === '1'
    ? describe
    : describe.skip;

/** Изолированные pg_temp-таблицы затеняют рабочие имена только в тестовой транзакции. */
describeDatabase('Индекс чанков и загрузка геометрии PostgreSQL', () => {
  it('мигрирует старые части, выбирает соседние пересечения и LOD, удерживает пакет мелких фигур', async () => {
    const prisma = new PrismaMainService(new ConfigService(process.env));
    const rollback = new Error('ROLLBACK_TEMP_WORKSHOP_GEOMETRY');
    await prisma.$connect();
    try {
      await expect(
        prisma.$transaction(
          async (tx) => {
            await tx.$executeRawUnsafe(`CREATE TEMP TABLE map_scene_pages (
          map_id integer, cell_x integer, cell_y integer, page_id integer,
          min_x double precision, min_y double precision, max_x double precision, max_y double precision,
          body text, PRIMARY KEY (map_id, cell_x, cell_y, page_id)
        ) ON COMMIT DROP`);
            await tx.$executeRawUnsafe(`CREATE TEMP TABLE map_scene_object_parts (
          map_id integer, object_id text, part_id text, cell_x integer, cell_y integer, page_id integer,
          min_x double precision, min_y double precision, max_x double precision, max_y double precision,
          PRIMARY KEY (map_id, part_id)
        ) ON COMMIT DROP`);
            await tx.$executeRawUnsafe(`CREATE TEMP TABLE map_scene_containers (
          map_id integer, id text, parent_id text, kind text, name text, visible boolean,
          locked boolean, order_key double precision, child_index integer, PRIMARY KEY (map_id, id)
        ) ON COMMIT DROP`);
            await tx.$executeRaw`INSERT INTO pg_temp.map_scene_containers
          VALUES (1, 'root', NULL, 'layer', 'Карта', true, false, 0, 0),
          (2, 'root', NULL, 'layer', 'Другая карта', true, false, 0, 0)`;

            const crossing = record('crossing', 2000, 100, 100);
            const future = record('future', 2200, 100, 100, 4);
            const distant = record('distant', 5000, 100, 100);
            const small = record('small', 2200, 100, 0.1);
            const label = record('label', 2200, 100, 100);
            label.shape = {
              ...label.shape,
              type: 'text',
              text: 'Подпись',
              fontSize: 2,
              fontFamily: 'serif',
            };
            await seedPage(tx, 1, 0, 0, [crossing]);
            await seedPage(tx, 1, 1, 0, [future, small, label]);
            await seedPage(tx, 1, 2, 0, [distant]);
            await seedPage(tx, 2, 1, 0, [record('other-map', 2200, 100, 100)]);
            const many = Array.from({ length: 600 }, (_, index) =>
              record(`bulk-${String(index).padStart(4, '0')}`, 2200, 200, 10),
            );
            for (let start = 0; start < many.length; start += 100)
              await seedPage(
                tx,
                1,
                1,
                1 + start / 100,
                many.slice(start, start + 100),
              );

            const migration = await readFile(
              resolve(
                process.cwd(),
                'libs/api/database-main/src/lib/prisma/migrations/20261206120000_workshop_part_chunk_ranges/migration.sql',
              ),
              'utf8',
            );
            // Миграция содержит только статические DDL/DML; все три отношения уже pg_temp.
            const [guard] = await tx.$queryRaw<{ temporary: boolean }[]>`
          SELECT count(*) = 3 AS temporary FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.oid = pg_my_temp_schema()
            AND c.relname IN ('map_scene_pages', 'map_scene_object_parts', 'map_scene_containers')`;
            expect(guard.temporary).toBe(true);
            for (const statement of migration
              .split(';')
              .filter((part) => part.trim()))
              await tx.$executeRawUnsafe(statement);

            const query = Object.assign(new SceneGeometryQueryDto(), {
              x: 2048,
              y: 0,
              width: 512,
              height: 512,
              revision: 1,
              zoom: 1,
            });
            const first = await readSceneGeometry(tx, 1, query);
            const ids = first.items.map(
              (item) => JSON.parse(item.record).shape.id,
            );
            expect(ids).toContain('crossing');
            for (const id of [
              'future',
              'small',
              'label',
              'distant',
              'other-map',
            ])
              expect(ids).not.toContain(id);
            expect(first.items).toHaveLength(601);
            expect(first.nextCursor).toBeNull();
            expect(first.containers.map((container) => container.id)).toEqual([
              'root',
            ]);
            // Порядок исходных полей не меняется JSONB-агрегацией транспортного пакета.
            expect(
              first.items.find(
                (item) => JSON.parse(item.record).shape.id === 'crossing',
              )?.record,
            ).toBe(JSON.stringify(crossing));

            const known = await readSceneGeometry(
              tx,
              1,
              Object.assign(new SceneGeometryQueryDto(), query, {
                knownParts: JSON.stringify(['crossing']),
              }),
            );
            expect(known.items).toHaveLength(600);
            const detailed = await readSceneGeometry(
              tx,
              1,
              Object.assign(new SceneGeometryQueryDto(), query, { zoom: 16 }),
            );
            const detailedIds = detailed.items.map(
              (item) => JSON.parse(item.record).shape.id,
            );
            expect(detailedIds).toEqual(
              expect.arrayContaining(['future', 'small', 'label']),
            );
            throw rollback;
          },
          { timeout: 30000 },
        ),
      ).rejects.toBe(rollback);
    } finally {
      await prisma.$disconnect();
    }
  }, 40000);
});

/** Минимальная валидная запись с детерминированным порядком сериализованных полей. */
function record(
  id: string,
  x: number,
  y: number,
  size: number,
  minZoom = 0,
): MapChunkShapeRecord {
  return {
    shape: {
      id,
      type: 'rectangle',
      x,
      y,
      width: size,
      height: size,
      strokeColor: 'var(--text-primary-color)',
      fillColor: 'var(--bg-primary-color)',
      opacity: 1,
      strokeWidth: 0,
      minZoom,
    },
    parentId: 'root',
    index: 0,
    node: {
      id: `node-${id}`,
      type: 'shape',
      shapeId: id,
      visible: true,
      isDirty: false,
      zIndex: 0,
      children: [],
    },
    bounds: { x, y, width: size, height: size },
  };
}

/** Заполняет только pg_temp, воспроизводя старый формат до новой миграции. */
async function seedPage(
  tx: Prisma.TransactionClient,
  mapId: number,
  cellX: number,
  pageId: number,
  records: MapChunkShapeRecord[],
) {
  const body = JSON.stringify(records);
  await tx.$executeRaw`INSERT INTO pg_temp.map_scene_pages
    VALUES (${mapId}, ${cellX}, 0, ${pageId}, -10000, -10000, 10000, 10000, ${body})`;
  await tx.$executeRaw`INSERT INTO pg_temp.map_scene_object_parts
    SELECT ${mapId}, value #>> '{shape,id}', value #>> '{shape,id}', ${cellX}, 0, ${pageId},
      (value #>> '{bounds,x}')::double precision, (value #>> '{bounds,y}')::double precision,
      (value #>> '{bounds,x}')::double precision + (value #>> '{bounds,width}')::double precision,
      (value #>> '{bounds,y}')::double precision + (value #>> '{bounds,height}')::double precision
    FROM jsonb_array_elements(${body}::jsonb) record(value)`;
}
