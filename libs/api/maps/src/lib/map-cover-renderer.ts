import type { WorldBounds } from '@wm/shared/workshop';
import { mapPreviewBounds, mapPreviewPixels } from '@wm/shared/workshop';
import sharp from 'sharp';

export const mapCoverFullSize = 1440;
const thumbnailSize = 512;

interface CoverTile {
  level: number;
  x: number;
  y: number;
  body: Buffer;
}

/** Размещает сохранённые PNG-тайлы в пределах карты и возвращает общий растр. */
export async function renderMapCover(bounds: WorldBounds, tiles: CoverTile[]) {
  const first = tiles[0];

  if (!first) throw new Error('Map cover has no preview tiles');

  const tileSize = mapPreviewBounds(first.level, first.x, first.y).width;
  const scale = Math.min(
    mapCoverFullSize / Math.max(bounds.width, bounds.height),
    mapPreviewPixels / tileSize,
  );
  const width = Math.max(1, Math.round(bounds.width * scale));
  const height = Math.max(1, Math.round(bounds.height * scale));
  const layers: { input: Buffer; left: number; top: number }[] = [];

  for (const tile of tiles) {
    const area = mapPreviewBounds(tile.level, tile.x, tile.y);
    const x = Math.round((area.x - bounds.x) * scale);
    const y = Math.round((area.y - bounds.y) * scale);
    const endX = Math.round((area.x + area.width - bounds.x) * scale);
    const endY = Math.round((area.y + area.height - bounds.y) * scale);
    const left = Math.max(0, x);
    const top = Math.max(0, y);
    const visibleWidth = Math.min(width, endX) - left;
    const visibleHeight = Math.min(height, endY) - top;
    if (visibleWidth <= 0 || visibleHeight <= 0) continue;

    const tileWidth = endX - x;
    const tileHeight = endY - y;
    const crop = {
      left: left - x,
      top: top - y,
      width: visibleWidth,
      height: visibleHeight,
    };
    const input = await sharp(tile.body)
      .resize(tileWidth, tileHeight, { fit: 'fill' })
      .png()
      .toBuffer();
    const cropped =
      visibleWidth === tileWidth && visibleHeight === tileHeight
        ? input
        : await sharp(input).extract(crop).png().toBuffer();
    layers.push({ input: cropped, left, top });
  }
  if (!layers.length) throw new Error('No preview tiles intersect the map');

  return sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite(layers)
    .png()
    .toBuffer();
}

/** Кодирует полный обзор и миниатюру с одинаковым охватом карты. */
export async function encodeMapCovers(image: Buffer) {
  const [full, thumbnail] = await Promise.all([
    sharp(image)
      .resize(mapCoverFullSize, mapCoverFullSize, {
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 86 })
      .toBuffer(),
    sharp(image)
      .resize(thumbnailSize, thumbnailSize, {
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 78 })
      .toBuffer(),
  ]);
  return { full, thumbnail };
}
