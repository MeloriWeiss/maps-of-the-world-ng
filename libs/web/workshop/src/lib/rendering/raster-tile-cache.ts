import { intersectsBounds, WorldBounds } from '@wm/shared/workshop';
import { WORKSHOP_RENDERING } from '../consts/workshop-rendering';
import type { RenderTile } from '../interfaces/workshop-rendering';
import { renderTileKey } from './render-tile-key';

/** Ограниченный LRU-кэш изображений. Владение холстом передаётся кэшу при записи. */
export class RasterTileCache {
  #tiles = new Map<string, RenderTile>();

  has(key: string) {
    return this.#tiles.has(key);
  }

  /** Проверяет наличие полного экрана уже исправленных тайлов, независимо от их временной версии. */
  covers(viewport: WorldBounds, level: number, zoom: number) {
    const size =
      WORKSHOP_RENDERING.tilePixels /
      2 ** (level / WORKSHOP_RENDERING.levelsPerOctave);
    const cells = new Set<string>();
    for (const tile of this.#tiles.values())
      if (tile.level === level && tile.zoom === zoom)
        cells.add(
          `${Math.round(tile.bounds.x / size)}:${Math.round(tile.bounds.y / size)}`,
        );
    const right = Math.ceil((viewport.x + viewport.width) / size);
    const bottom = Math.ceil((viewport.y + viewport.height) / size);
    for (let y = Math.floor(viewport.y / size); y < bottom; y++)
      for (let x = Math.floor(viewport.x / size); x < right; x++)
        if (!cells.has(`${x}:${y}`)) return false;
    return true;
  }

  /** Восстанавливает изменённые фрагменты внутри тайлов, сохраняя их остальное содержимое. */
  repairRegions(
    regions: readonly WorldBounds[],
    draw: (
      ctx: CanvasRenderingContext2D,
      bounds: WorldBounds,
      zoom: number,
    ) => void,
  ) {
    for (const tile of this.#tiles.values()) {
      const scale = 2 ** (tile.level / WORKSHOP_RENDERING.levelsPerOctave);
      const padding = WORKSHOP_RENDERING.tilePadding / scale;
      const bounds = {
        x: tile.bounds.x - padding,
        y: tile.bounds.y - padding,
        width: tile.bounds.width + padding * 2,
        height: tile.bounds.height + padding * 2,
      };
      const affected = regions.filter((region) =>
        intersectsBounds(bounds, region),
      );
      if (!affected.length) continue;
      const ctx = tile.canvas.getContext('2d');
      if (!ctx) continue;
      ctx.save();
      ctx.setTransform(
        scale,
        0,
        0,
        scale,
        -bounds.x * scale,
        -bounds.y * scale,
      );
      ctx.beginPath();
      for (const region of affected)
        ctx.rect(region.x, region.y, region.width, region.height);
      ctx.clip();
      ctx.clearRect(bounds.x, bounds.y, bounds.width, bounds.height);
      try {
        draw(ctx, bounds, tile.zoom);
      } finally {
        ctx.restore();
      }
    }
  }

  /** Сохраняет актуальные незатронутые тайлы после локального изменения геометрии. */
  advanceVersion(from: number, to: number) {
    const next = new Map<string, RenderTile>();
    for (const tile of this.#tiles.values()) {
      if (tile.rasterVersion !== from && tile.rasterVersion !== to) {
        next.set(tile.key, tile);
        continue;
      }
      const key = renderTileKey(
        to,
        tile.level,
        tile.zoom,
        Math.round(tile.bounds.x / tile.bounds.width),
        Math.round(tile.bounds.y / tile.bounds.height),
      );
      const previous = next.get(key);
      if (previous) this.#release(previous);
      next.set(key, { ...tile, key, rasterVersion: to });
    }
    this.#tiles = next;
  }

  /** Заменяет тайл и освобождает холсты, вышедшие за лимит памяти. */
  put(tile: RenderTile) {
    const previous = this.#tiles.get(tile.key);
    if (previous) this.#release(previous);
    this.#tiles.delete(tile.key);
    this.#tiles.set(tile.key, tile);

    while (this.#tiles.size > WORKSHOP_RENDERING.maxCachedTiles) {
      const oldest = this.#tiles.values().next().value;
      if (!oldest) break;
      this.#tiles.delete(oldest.key);
      this.#release(oldest);
    }
  }

  /**
   * Возвращает только готовые видимые изображения: ближайший масштаб рисуется последним.
   * Перебор ограничен размером кэша и не зависит от числа объектов карты.
   */
  visible(viewport: WorldBounds, zoom: number, rasterVersion: number) {
    const tiles = [...this.#tiles.values()].filter((tile) =>
      intersectsBounds(tile.bounds, viewport),
    );
    tiles.sort((a, b) => {
      const revisionOrder =
        Number(a.rasterVersion === rasterVersion) -
        Number(b.rasterVersion === rasterVersion);
      return (
        revisionOrder ||
        Math.abs(Math.log2(b.zoom / zoom)) - Math.abs(Math.log2(a.zoom / zoom))
      );
    });
    for (const tile of tiles) {
      this.#tiles.delete(tile.key);
      this.#tiles.set(tile.key, tile);
    }
    return tiles;
  }

  /** Удаляет временное изображение прежней сцены после подготовки нового кадра. */
  discardStale(rasterVersion: number) {
    for (const [key, tile] of this.#tiles) {
      if (tile.rasterVersion === rasterVersion) continue;
      this.#tiles.delete(key);
      this.#release(tile);
    }
  }

  /** Освобождает и записи, и память растров всех уровней. */
  clear() {
    for (const tile of this.#tiles.values()) this.#release(tile);
    this.#tiles.clear();
  }

  #release(tile: RenderTile) {
    tile.canvas.width = 0;
    tile.canvas.height = 0;
  }
}
