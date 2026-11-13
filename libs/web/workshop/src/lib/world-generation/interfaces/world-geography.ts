import type { WorldGenerationConfig } from '@wm/shared/workshop';

/** Горизонтальный участок суши в нормализованной сетке предпросмотра. */
export interface WorldLandRun {
  x: number;
  y: number;
  length: number;
}

/** Положение природного объекта, не зависящее от выбранного изображения. */
export interface WorldMarker {
  x: number;
  y: number;
  role: 'forest' | 'mountain';
  size: number;
}

/** География, общая для предпросмотра и применения в сцену. */
export interface WorldGeography {
  columns: number;
  rows: number;
  land: WorldLandRun[];
  markers: WorldMarker[];
}

/** Применяется только тот рецепт, по которому построен показанный предпросмотр. */
export interface WorldGenerationPreview {
  config: WorldGenerationConfig;
  geography: WorldGeography;
}
