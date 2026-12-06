-- Диапазон занимает постоянное место даже у фигуры, пересекающей миллионы чанков.
-- Границы на стыке включают соседний чанк: лишнего кандидата отсечёт viewport.
ALTER TABLE "map_scene_object_parts"
  ADD COLUMN "min_cell_x" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "max_cell_x" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "min_cell_y" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "max_cell_y" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "min_render_zoom" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN "max_render_zoom" DOUBLE PRECISION,
  ADD COLUMN "body_bytes" INTEGER NOT NULL DEFAULT 0;

UPDATE "map_scene_object_parts" SET
  "min_cell_x" = floor("min_x" / 2048)::integer,
  "max_cell_x" = floor("max_x" / 2048)::integer,
  "min_cell_y" = floor("min_y" / 2048)::integer,
  "max_cell_y" = floor("max_y" / 2048)::integer;

-- Каждая существующая страница разбирается один раз. Исходная геометрия не меняется.
WITH records AS (
  SELECT p."map_id", r.value AS record
  FROM "map_scene_pages" p
  CROSS JOIN LATERAL jsonb_array_elements(p."body"::jsonb) r(value)
)
UPDATE "map_scene_object_parts" part
SET "min_render_zoom" = greatest(
      CASE WHEN jsonb_typeof(r.record #> '{shape,minZoom}') = 'number'
        THEN (r.record #>> '{shape,minZoom}')::double precision ELSE 0 END,
      1.0 / greatest(part."max_x" - part."min_x", part."max_y" - part."min_y", 0.000001),
      CASE WHEN r.record #>> '{shape,type}' = 'text'
        AND jsonb_typeof(r.record #> '{shape,fontSize}') = 'number'
        THEN 8.0 / greatest((r.record #>> '{shape,fontSize}')::double precision, 0.000001)
        ELSE 0 END
    ),
    "body_bytes" = octet_length(r.record::text),
    "max_render_zoom" = CASE
      WHEN jsonb_typeof(r.record #> '{shape,maxZoom}') = 'number'
      THEN (r.record #>> '{shape,maxZoom}')::double precision ELSE NULL END
FROM records r
WHERE part."map_id" = r."map_id" AND part."part_id" = r.record #>> '{shape,id}';

CREATE INDEX "map_scene_object_parts_chunk_ranges_idx"
ON "map_scene_object_parts" USING GIST (
  int4range("min_cell_x", "max_cell_x", '[]'),
  int4range("min_cell_y", "max_cell_y", '[]')
);
