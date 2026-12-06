/** Единый ключ растра при построении и переносе неизменённых тайлов в новую версию. */
export function renderTileKey(
  version: number,
  level: number,
  zoom: number,
  x: number,
  y: number,
) {
  return `${version}:${level}:${zoom}:${x}:${y}`;
}
