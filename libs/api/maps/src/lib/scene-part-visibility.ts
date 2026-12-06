import {
  mapDetail,
  MapChunkShapeRecord,
  WorldBounds,
} from '@wm/shared/workshop';

/**
 * Готовит поисковые пороги части при публикации, не создавая браузерную фигуру.
 * У старых сериализованных подписей нет отдельного порога различимости шрифта.
 */
export function scenePartVisibility(
  record: MapChunkShapeRecord,
  bounds: WorldBounds,
) {
  const finite = (value: unknown, fallback: number) =>
    typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  const shape = record.shape;
  const extent = Math.max(bounds.width, bounds.height, 0.000001);
  const fontThreshold =
    shape['type'] === 'text'
      ? mapDetail.minTextPixels /
        Math.max(finite(shape['fontSize'], 0), 0.000001)
      : 0;

  return {
    minRenderZoom: Math.max(
      finite(shape['minZoom'], 0),
      mapDetail.minShapePixels / extent,
      fontThreshold,
    ),
    maxRenderZoom:
      typeof shape['maxZoom'] === 'number' && Number.isFinite(shape['maxZoom'])
        ? shape['maxZoom']
        : null,
  };
}
