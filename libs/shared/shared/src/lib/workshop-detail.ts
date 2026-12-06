/** Общие пороги различимости для серверного отбора и браузерного рендера. */
export const mapDetail = {
  minShapePixels: 1,
  minTextPixels: 8,
  zoomStepsPerOctave: 2,
} as const;

/**
 * Диапазон масштаба, для которого один набор геометрии покрывает все видимые детали.
 * @param zoom Положительный конечный масштаб камеры.
 */
export function mapGeometryZoomBand(zoom: number) {
  const bucket = Math.floor(Math.log2(zoom) * mapDetail.zoomStepsPerOctave);
  return {
    bucket,
    min: 2 ** (bucket / mapDetail.zoomStepsPerOctave),
    max: 2 ** ((bucket + 1) / mapDetail.zoomStepsPerOctave),
  };
}
