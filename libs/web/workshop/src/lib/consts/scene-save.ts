/** Ограничивает размер одного запроса, сохраняя возможность загрузить большой мир частями. */
export const SCENE_SAVE_LIMITS = {
  bundlePayloadBytes: 16 * 1024 * 1024,
  bundleParts: 10_000,
  previewLeafTiles: 8192,
  previewTiles: 12_000,
  overviewDetailRatio: 0.6,
} as const;
