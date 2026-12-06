import { WORKSHOP_RENDERING } from '../consts/workshop-rendering';
import type { WorldBounds } from '@wm/shared/workshop';
import type {
  RenderTile,
  SceneRenderRequest,
} from '../interfaces/workshop-rendering';
import { RasterTileCache } from './raster-tile-cache';
import { RasterTileBuilder } from './raster-tile-builder';
import { RenderTaskQueue } from './render-task-queue';
import { SceneRenderIndex } from './scene-render-index';
import {
  ShapeInteractionLayer,
  shapeInteractionBounds,
} from './shape-interaction-layer';
import { SceneRegionRenderer } from './scene-region-renderer';
import type { GraphNode } from '../nodes';
import type { Shape } from '../shapes';
import { renderTileKey } from './render-tile-key';

/**
 * Собирает кадр только из готовых изображений. Движение камеры не обходит фигуры.
 * Индекс, проверка готовности геометрии и растеризация выполняются очередью с запасом
 * за экраном. Панорамирование внутри набора тайлов не прерывает подготовку;
 * уточнение после смены масштаба начинается после паузы камеры.
 */
export class ChunkRenderer {
  #cache = new RasterTileCache();
  #index = new SceneRenderIndex();
  #builder = new RasterTileBuilder(this.#index);
  #queue = new RenderTaskQueue();
  #rootId = '';
  #indexedVersion = -1;
  #viewportKey = '';
  #requestKey = '';
  #refreshVersion = 0;
  #cameraIdleUntil = 0;
  #zoom: number | null = null;
  #viewportTimer: ReturnType<typeof setTimeout> | null = null;
  #interaction: ShapeInteractionLayer | null = null;
  #interactionRasterVersion = 0;
  #overviewMasks: WorldBounds[] = [];
  #interactionRoot: GraphNode | null = null;

  /** Фиксирует фон до первого изменения фигур и приостанавливает порционную растеризацию. */
  beginInteraction(
    root: GraphNode,
    shapes: readonly Shape[],
    viewport: WorldBounds,
    zoom: number,
    rasterVersion: number,
    drawOverview: (ctx: CanvasRenderingContext2D) => void,
  ) {
    this.#queue.cancel();
    if (this.#viewportTimer !== null) clearTimeout(this.#viewportTimer);
    this.#viewportTimer = null;
    const previous = this.#interaction;
    const originalAreas = shapes.map((shape) =>
      shapeInteractionBounds(shape, zoom),
    );
    const background = new SceneRegionRenderer(
      root,
      originalAreas,
      new Set(shapes.map((shape) => shape.id)),
    );
    this.#interaction = null;
    try {
      this.#interaction = new ShapeInteractionLayer(
        shapes,
        viewport,
        zoom,
        originalAreas,
        (ctx) => {
          if (root.id === this.#rootId && previous?.matches(viewport, zoom)) {
            previous.draw(ctx);
            return;
          }
          this.#drawOverview(ctx, viewport, () => drawOverview(ctx));
          for (const tile of this.#cache.visible(viewport, zoom, rasterVersion))
            this.#drawTile(ctx, tile);
        },
        (ctx) => background.draw(ctx, viewport, zoom),
      );
    } finally {
      previous?.destroy();
    }
    this.#interactionRasterVersion = rasterVersion;
    this.#interactionRoot = root;
    if (this.#interaction) {
      this.#cache.repairRegions(originalAreas, (ctx, bounds, tileZoom) =>
        background.draw(ctx, bounds, tileZoom),
      );
      this.#overviewMasks.push(...this.#interaction.originalAreas);
    }
    this.#requestKey = '';
  }

  /** Исправляет локальные фрагменты кэша и передаёт им жест без ожидания полной растеризации. */
  finishInteraction(
    rasterVersion: number,
    viewport: WorldBounds,
    zoom: number,
  ) {
    if (this.#interaction) {
      const areas = this.#interaction.changedAreas();
      if (this.#interactionRoot) {
        const scene = new SceneRegionRenderer(this.#interactionRoot, areas);
        this.#cache.repairRegions(areas, (ctx, bounds, zoom) =>
          scene.draw(ctx, bounds, zoom),
        );
      }
      this.#cache.advanceVersion(this.#interactionRasterVersion, rasterVersion);
      this.#interaction.finishedRasterVersion = rasterVersion;
      if (this.#cache.covers(viewport, this.#level(zoom, viewport), zoom)) {
        this.#interaction.destroy();
        this.#interaction = null;
        this.#interactionRoot = null;
      }
    }
    this.#requestKey = '';
  }

  /** Уведомляет очередь о новых страницах или изображениях без обхода геометрии. */
  refresh() {
    this.#refreshVersion++;
  }

  /**
   * Рисует обзор одним проходом и накладывает ограниченный набор кэшированных тайлов.
   * При смене масштаба предыдущие уровни остаются временным изображением карты.
   */
  render(
    ctx: CanvasRenderingContext2D,
    request: SceneRenderRequest,
    drawOverview: () => void,
  ) {
    const { root, viewport, zoom, graphVersion, rasterVersion } = request;
    if (root.id !== this.#rootId) {
      this.destroy();
      this.#rootId = root.id;
    }
    const level = this.#level(zoom, viewport);
    const preparationBounds = this.#preparationBounds(
      viewport,
      level,
      request.rasterPrefetchTiles ?? WORKSHOP_RENDERING.rasterPrefetchTiles,
    );
    if (
      this.#interaction &&
      this.#interaction.finishing &&
      this.#interaction.finishedRasterVersion !== rasterVersion
    ) {
      this.#interaction.destroy();
      this.#interaction = null;
      this.#cache.discardStale(rasterVersion);
      this.#requestKey = '';
    }
    if (!this.#interaction || !this.#interaction.matches(viewport, zoom)) {
      this.#drawOverview(ctx, viewport, drawOverview);
      for (const tile of this.#cache.visible(viewport, zoom, rasterVersion))
        this.#drawTile(ctx, tile);
    }
    this.#interaction?.draw(ctx, zoom);
    if (this.#interaction && !this.#interaction.finishing) return;

    const viewportKey = `${viewport.x}:${viewport.y}:${viewport.width}:${viewport.height}:${zoom}`;
    const cameraChanged = viewportKey !== this.#viewportKey;
    if (cameraChanged) {
      if (zoom !== this.#zoom) {
        this.#cameraIdleUntil =
          performance.now() + WORKSHOP_RENDERING.cameraIdleMs;
      }
      request.cameraChanged();
      this.#scheduleViewportUpdate(request, preparationBounds);
    }
    this.#zoom = zoom;
    this.#viewportKey = viewportKey;
    const areaKey = `${preparationBounds.x}:${preparationBounds.y}:${preparationBounds.width}:${preparationBounds.height}`;
    const requestKey = `${root.id}:${graphVersion}:${rasterVersion}:${level}:${zoom}:${areaKey}:${this.#refreshVersion}`;
    if (requestKey === this.#requestKey) return;
    this.#requestKey = requestKey;
    if (request.independentViewportLoading)
      this.#scheduleViewportUpdate(request, preparationBounds);
    this.#queue.replace(
      this.#prepare(
        { ...request, viewport: { ...viewport } },
        level,
        preparationBounds,
      ),
      Math.max(0, this.#cameraIdleUntil - performance.now()),
      request.redraw,
    );
  }

  /** Закрывает очередь и освобождает ресурсы при уходе со страницы или смене карты. */
  destroy() {
    if (this.#viewportTimer !== null) clearTimeout(this.#viewportTimer);
    this.#viewportTimer = null;
    this.#queue.cancel();
    this.#interaction?.destroy();
    this.#interaction = null;
    this.#interactionRoot = null;
    this.#overviewMasks = [];
    this.#cache.clear();
    this.#index.clear();
    this.#indexedVersion = -1;
    this.#viewportKey = '';
    this.#requestKey = '';
    this.#cameraIdleUntil = 0;
    this.#zoom = null;
  }

  /** Не позволяет сохранённому PNG возвращать старое положение локально перемещённых фигур. */
  #drawOverview(
    ctx: CanvasRenderingContext2D,
    viewport: WorldBounds,
    draw: () => void,
  ) {
    ctx.save();
    for (const area of this.#overviewMasks) {
      if (
        area.x + area.width < viewport.x ||
        area.y + area.height < viewport.y ||
        area.x > viewport.x + viewport.width ||
        area.y > viewport.y + viewport.height
      )
        continue;
      ctx.beginPath();
      ctx.rect(viewport.x, viewport.y, viewport.width, viewport.height);
      ctx.rect(area.x, area.y, area.width, area.height);
      ctx.clip('evenodd');
    }
    draw();
    ctx.restore();
  }

  /**
   * После движения внутри того же набора тайлов уточняет готовность редактирования.
   * Эта проверка не отменяет уже исполняющуюся растеризацию соседних участков.
   */
  #scheduleViewportUpdate(request: SceneRenderRequest, bounds: WorldBounds) {
    if (this.#viewportTimer !== null) clearTimeout(this.#viewportTimer);
    this.#viewportTimer = setTimeout(() => {
      this.#viewportTimer = null;
      request.prepareViewport(bounds);
    }, WORKSHOP_RENDERING.cameraIdleMs);
  }

  /** Возвращает привязанный к сетке запас, который не меняется при каждом пикселе движения. */
  #preparationBounds(
    viewport: WorldBounds,
    level: number,
    margin: number,
  ): WorldBounds {
    const size =
      WORKSHOP_RENDERING.tilePixels /
      2 ** (level / WORKSHOP_RENDERING.levelsPerOctave);
    const left = Math.floor(viewport.x / size) - margin;
    const top = Math.floor(viewport.y / size) - margin;
    const right = Math.ceil((viewport.x + viewport.width) / size) + margin;
    const bottom = Math.ceil((viewport.y + viewport.height) / size) + margin;

    return {
      x: left * size,
      y: top * size,
      width: (right - left) * size,
      height: (bottom - top) * size,
    };
  }

  *#prepare(
    request: SceneRenderRequest,
    level: number,
    preparationBounds: WorldBounds,
  ): Generator<void, void, unknown> {
    if (!request.independentViewportLoading)
      request.prepareViewport(preparationBounds);
    yield;
    if (this.#indexedVersion !== request.graphVersion) {
      yield* this.#index.rebuild(request.root);
      this.#indexedVersion = request.graphVersion;
    }

    const scale = 2 ** (level / WORKSHOP_RENDERING.levelsPerOctave);
    const size = WORKSHOP_RENDERING.tilePixels / scale;
    const { viewport } = request;
    const left = Math.floor(viewport.x / size);
    const top = Math.floor(viewport.y / size);
    const right = Math.ceil((viewport.x + viewport.width) / size);
    const bottom = Math.ceil((viewport.y + viewport.height) / size);
    let visibleReady = true;
    // Сначала экран, затем ближайшее и внешнее кольца: запас не задерживает видимый кадр.
    const prefetch =
      request.rasterPrefetchTiles ?? WORKSHOP_RENDERING.rasterPrefetchTiles;
    for (let ring = 0; ring <= prefetch; ring++) {
      for (let y = top - ring; y < bottom + ring; y++) {
        for (let x = left - ring; x < right + ring; x++) {
          if (
            ring > 0 &&
            x >= left - ring + 1 &&
            x < right + ring - 1 &&
            y >= top - ring + 1 &&
            y < bottom + ring - 1
          )
            continue;
          const key = renderTileKey(
            request.rasterVersion,
            level,
            request.zoom,
            x,
            y,
          );
          const bounds = {
            x: x * size,
            y: y * size,
            width: size,
            height: size,
          };
          if (!this.#cache.has(key) && request.ready(bounds)) {
            const tile = yield* this.#builder.build({
              key,
              level,
              zoom: request.zoom,
              rasterVersion: request.rasterVersion,
              bounds,
            });
            this.#cache.put(tile);
          }
          if (ring === 0 && !this.#cache.has(key)) visibleReady = false;
          yield;
        }
      }
      if (ring === 0 && visibleReady && this.#interaction?.finishing) {
        this.#interaction.destroy();
        this.#interaction = null;
        request.redraw();
      }
    }
    this.#cache.discardStale(request.rasterVersion);
  }

  /** Большой экран не должен требовать больше тайлов, чем может удержать кэш. */
  #level(zoom: number, viewport: WorldBounds) {
    let level = Math.ceil(Math.log2(zoom) * WORKSHOP_RENDERING.levelsPerOctave);
    while (true) {
      const size =
        WORKSHOP_RENDERING.tilePixels /
        2 ** (level / WORKSHOP_RENDERING.levelsPerOctave);
      const columns =
        Math.ceil((viewport.x + viewport.width) / size) -
        Math.floor(viewport.x / size);
      const rows =
        Math.ceil((viewport.y + viewport.height) / size) -
        Math.floor(viewport.y / size);
      const margin = WORKSHOP_RENDERING.rasterPrefetchTiles * 2;
      if (
        (columns + margin) * (rows + margin) <=
        WORKSHOP_RENDERING.maxCachedTiles
      )
        return level;
      level--;
    }
  }

  /** Общие округлённые границы соседних тайлов предотвращают швы между ними. */
  #drawTile(ctx: CanvasRenderingContext2D, tile: RenderTile) {
    const { canvas, bounds } = tile;
    const { tilePixels, tilePadding } = WORKSHOP_RENDERING;
    const transform = ctx.getTransform();
    const left = Math.round(bounds.x * transform.a + transform.e);
    const top = Math.round(bounds.y * transform.d + transform.f);
    const right = Math.round(
      (bounds.x + bounds.width) * transform.a + transform.e,
    );
    const bottom = Math.round(
      (bounds.y + bounds.height) * transform.d + transform.f,
    );
    if (right <= left || bottom <= top) return;
    const paddingX = ((right - left) * tilePadding) / tilePixels;
    const paddingY = ((bottom - top) * tilePadding) / tilePixels;

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.beginPath();
    ctx.rect(left, top, right - left, bottom - top);
    ctx.clip();
    ctx.clearRect(left, top, right - left, bottom - top);
    ctx.drawImage(
      canvas,
      left - paddingX,
      top - paddingY,
      right - left + paddingX * 2,
      bottom - top + paddingY * 2,
    );
    ctx.restore();
  }
}
