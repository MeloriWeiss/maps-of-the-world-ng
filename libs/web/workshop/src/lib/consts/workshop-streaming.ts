/** Ограничения рабочего набора серверной карты; не зависят от полного размера мира. */
export const WORKSHOP_STREAMING = {
  pageBodyCacheBytes: 32 * 1024 * 1024,
  loadedPages: 64,
  concurrentAreas: 2,
  coveredAreas: 64,
  discoverySideCells: 64,
  cachedPagesPerRequest: 64,
  viewportMarginRatio: 0.08,
  knownPartsPerRequest: 64,
  knownPartsQueryBytes: 3500,
} as const;
