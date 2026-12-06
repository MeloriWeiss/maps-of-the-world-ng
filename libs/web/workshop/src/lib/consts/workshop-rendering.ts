import { mapDetail } from '@wm/shared/workshop';

/** Ограничения интерактивной отрисовки; размеры указаны в пикселях холста. */
export const WORKSHOP_RENDERING = {
  tilePixels: 512,
  tilePadding: 1,
  maxCachedTiles: 96,
  rasterPrefetchTiles: 2,
  previewPrefetchTiles: 1,
  cameraIdleMs: 120,
  workSliceMs: 4,
  workIntervalMs: 16,
  levelsPerOctave: 2,
  minShapePixels: mapDetail.minShapePixels,
  minTextPixels: mapDetail.minTextPixels,
  minGridPixels: 24,
  maxShapeCells: 64,
  maxQueryCells: 256,
} as const;
