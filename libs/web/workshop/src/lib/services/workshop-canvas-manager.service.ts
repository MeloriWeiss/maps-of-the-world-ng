import {
  computed,
  DestroyRef,
  effect,
  inject,
  Injectable,
  NgZone,
  signal,
} from '@angular/core';
import { WorkshopCanvasService } from './workshop-canvas.service';
import { WorkshopCoordsService } from './workshop-coords.service';
import { fromEvent } from 'rxjs';
import { WorkshopShapesService } from './workshop-shapes.service';
import { Bounds } from '../interfaces';
import { WorkshopSceneGraphStorageService } from './workshop-scene-graph-storage.service';
import { WorkshopChunksService } from './workshop-chunks.service';
import { ChunkRenderer } from '../rendering/chunk-renderer';
import { canvasColor } from '../rendering/palette';
import { WorkshopModeService } from './workshop-mode.service';
import { WORKSHOP_RENDERING } from '../consts/workshop-rendering';
import type { Shape } from '../shapes';

/** Управляет жизненным циклом и настройкой холста редактора Workshop. */
@Injectable()
export class WorkshopCanvasManagerService {
  #workshopCanvasService = inject(WorkshopCanvasService);
  #workshopShapesService = inject(WorkshopShapesService);
  #workshopSceneGraphStorageService = inject(WorkshopSceneGraphStorageService);
  #workshopCoordsService = inject(WorkshopCoordsService);
  #mode = inject(WorkshopModeService);
  #chunks = inject(WorkshopChunksService);
  #renderer = new ChunkRenderer();
  #zone = inject(NgZone);
  #destroyed = false;
  #frameId: number | null = null;
  #interactionVersion = signal(0);
  #selectionBounds = computed(() => {
    this.#interactionVersion();
    this.#workshopSceneGraphStorageService.graphVersion();
    this.#workshopShapesService.selectedShapes();
    return this.#workshopShapesService.getSelectionBounds();
  });

  constructor() {
    this.#chunks.previewChanged = () => this.requestRedraw();
    this.#chunks.changed = () => {
      this.#renderer.refresh();
      this.requestRedraw();
    };
    inject(DestroyRef).onDestroy(() => {
      this.#destroyed = true;
      if (this.#frameId !== null) cancelAnimationFrame(this.#frameId);
      this.#renderer.destroy();
    });
    effect(() => {
      this.#workshopSceneGraphStorageService.graphVersion();
      if (this.#workshopCanvasService.ctx) this.requestRedraw();
    });
  }

  #rootNode = this.#workshopSceneGraphStorageService.nodesRoot;

  useOffscreen = signal(false);
  showGrid = signal(true);

  #frameScheduled = false;
  #dirtyForRedraw = false;

  stats_renderedNodesLastFrame = 0; // всего отрисовано
  stats_culledNodesLastFrame = 0; // отсечено по viewport
  stats_totalNodesLastFrame = 0; // всего обойдено в дереве

  /** Очищает пиксели холста и сбрасывает его преобразование координат. */
  clearCanvas() {
    const canvas = this.#workshopCanvasService.canvasRef.nativeElement;

    this.#workshopCanvasService.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.#workshopCanvasService.ctx.clearRect(
      0,
      0,
      canvas.width,
      canvas.height,
    );
  }

  /** Сбрасывает пользовательское содержимое сцены и перерисовывает холст. */
  async clearUserContent() {
    if (this.#mode.isReadOnly()) return;
    this.#workshopShapesService.endOperation();
    await this.#chunks.prepareSceneReplacement();
    if (this.#destroyed) return;
    this.#workshopShapesService.beginOperation();
    this.#workshopShapesService.clearSelection();
    this.#workshopSceneGraphStorageService.clearStorage();
    this.#chunks.clearViewport();
    this.#workshopShapesService.endOperation();
    this.#workshopSceneGraphStorageService.saveToStorage();
    this.#workshopShapesService.resetHistory();
    this.redraw();
  }

  /** Создаёт быстрый слой до изменения геометрии, сохраняя остальную карту в растре. */
  beginShapeInteraction(shapes: readonly Shape[]) {
    if (!shapes.length) return;
    const viewport = this.#workshopCoordsService.worldViewport;
    this.#renderer.beginInteraction(
      this.#rootNode(),
      shapes,
      viewport,
      this.#workshopCoordsService.zoom,
      this.#workshopSceneGraphStorageService.rasterVersion,
      (ctx) => this.#chunks.drawOverview(ctx, viewport),
    );
  }

  /** Обновляет фигуры и рамку в ближайшем кадре без изменения версии всей сцены. */
  updateShapeInteraction() {
    this.#interactionVersion.update((version) => version + 1);
    this.requestRedraw();
  }

  /** Передаёт завершённое преобразование обычной очереди, удерживая фигуру до готовности тайлов. */
  finishShapeInteraction() {
    this.#renderer.finishInteraction(
      this.#workshopSceneGraphStorageService.rasterVersion,
      this.#workshopCoordsService.worldViewport,
      this.#workshopCoordsService.zoom,
    );
    this.updateShapeInteraction();
  }

  /** Полностью перерисовывает видимую область сцены. */
  redraw() {
    // сброс статистики
    this.stats_renderedNodesLastFrame = 0;
    this.stats_culledNodesLastFrame = 0;
    this.stats_totalNodesLastFrame = 0;

    const ctx = this.#workshopCanvasService.ctx;

    this.clearCanvas();

    const zoom = this.#workshopCoordsService.zoom;

    ctx.translate(
      -this.#workshopCoordsService.cameraX,
      -this.#workshopCoordsService.cameraY,
    );
    ctx.scale(zoom, zoom);

    this.render();
  }

  /** Отрисовывает сцену, сетку, фон и рамку выделения. */
  render() {
    const ctx = this.#workshopCanvasService.ctx;
    const zoom = this.#workshopCoordsService.zoom;
    const viewport = this.#workshopCoordsService.worldViewport;

    ctx.clearRect(viewport.x, viewport.y, viewport.width, viewport.height);
    this.#zone.runOutsideAngular(() => {
      this.#renderer.render(
        ctx,
        {
          root: this.#rootNode(),
          viewport,
          zoom,
          graphVersion: this.#workshopSceneGraphStorageService.graphVersion(),
          rasterVersion: this.#workshopSceneGraphStorageService.rasterVersion,
          independentViewportLoading: this.#chunks.usesViewportGeometry,
          rasterPrefetchTiles: this.#chunks.usesViewportGeometry
            ? 0
            : WORKSHOP_RENDERING.rasterPrefetchTiles,
          cameraChanged: () => this.#chunks.suspendViewportEditing(),
          prepareViewport: (bounds) =>
            this.#chunks.update(
              this.#workshopCoordsService.worldViewport,
              bounds,
            ),
          ready: (bounds) => this.#chunks.ready(bounds),
          redraw: () => this.requestRedraw(),
        },
        () => this.#chunks.drawOverview(ctx, viewport),
      );
    });
    ctx.save();
    ctx.globalCompositeOperation = 'destination-over';
    if (this.showGrid()) this.#drawGrid(ctx, viewport, zoom);
    ctx.fillStyle = canvasColor('--workshop-map-bg-color');
    ctx.fillRect(viewport.x, viewport.y, viewport.width, viewport.height);
    ctx.restore();
    this.#drawSelection();
  }

  /** Рисует сетку с шагом, выбранным для текущего масштаба. */
  #drawGrid(ctx: CanvasRenderingContext2D, viewport: Bounds, zoom: number) {
    const baseGridSize = this.#gridSizeForZoom(zoom);
    const multiplier = Math.max(
      1,
      2 **
        Math.ceil(
          Math.log2(WORKSHOP_RENDERING.minGridPixels / (baseGridSize * zoom)),
        ),
    );
    const gridSize = baseGridSize * multiplier;
    const startX = Math.floor(viewport.x / gridSize) * gridSize;
    const endX = viewport.x + viewport.width;
    const startY = Math.floor(viewport.y / gridSize) * gridSize;
    const endY = viewport.y + viewport.height;

    ctx.strokeStyle = canvasColor('--workshop-grid-color');
    ctx.lineWidth = 1 / zoom;

    ctx.beginPath();
    for (let x = startX; x <= endX; x += gridSize) {
      ctx.moveTo(x, viewport.y);
      ctx.lineTo(x, endY);
    }

    for (let y = startY; y <= endY; y += gridSize) {
      ctx.moveTo(viewport.x, y);
      ctx.lineTo(endX, y);
    }
    ctx.stroke();
  }

  /** Планирует перерисовку на ближайшем кадре браузера. */
  requestRedraw() {
    if (this.#destroyed) return;
    this.#dirtyForRedraw = true;

    if (this.#frameScheduled) return;
    this.#frameScheduled = true;

    this.#frameId = requestAnimationFrame(() => {
      this.#frameId = null;
      this.#frameScheduled = false;

      if (!this.#dirtyForRedraw) return;
      this.#dirtyForRedraw = false;

      this.redraw();
    });
  }

  /** Создаёт поток горячих клавиш для отмены, повтора и удаления объектов. */
  listenKeyEvents() {
    return fromEvent<KeyboardEvent, void>(document.body, 'keydown', (e) => {
      if (this.#mode.isReadOnly() || this.#mode.isBusy()) return;
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        (e.target instanceof HTMLElement && e.target.isContentEditable)
      )
        return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) this.#workshopShapesService.redo();
        else this.#workshopShapesService.undo();
      }
      if (e.key === 'Delete') {
        this.#workshopShapesService.deleteSelectedShapes();
      }
      this.redraw();
    });
  }

  /** Возвращает читаемый шаг сетки для заданного масштаба. */
  #gridSizeForZoom(zoom: number) {
    if (zoom < 0.2) return 2000;
    if (zoom < 0.6) return 500;
    if (zoom < 1.5) return 100;
    return 25;
  }

  /** Рисует рамку и маркеры вокруг выбранных фигур. */
  #drawSelection() {
    const bounds = this.#selectionBounds();
    if (!bounds) return;

    const ctx = this.#workshopCanvasService.ctx;
    const zoom = this.#workshopCoordsService.zoom;
    const handleSize = 8 / zoom;
    const halfHandle = handleSize / 2;
    const points = [
      [bounds.x, bounds.y],
      [bounds.x + bounds.width / 2, bounds.y],
      [bounds.x + bounds.width, bounds.y],
      [bounds.x + bounds.width, bounds.y + bounds.height / 2],
      [bounds.x + bounds.width, bounds.y + bounds.height],
      [bounds.x + bounds.width / 2, bounds.y + bounds.height],
      [bounds.x, bounds.y + bounds.height],
      [bounds.x, bounds.y + bounds.height / 2],
    ];

    ctx.save();
    ctx.globalAlpha = 1;
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = '#0199dc';
    ctx.fillStyle = '#ffffff';
    ctx.lineWidth = 1 / zoom;
    ctx.setLineDash([4 / zoom, 3 / zoom]);
    ctx.strokeRect(bounds.x, bounds.y, bounds.width, bounds.height);
    ctx.setLineDash([]);

    for (const [x, y] of points) {
      ctx.fillRect(x - halfHandle, y - halfHandle, handleSize, handleSize);
      ctx.strokeRect(x - halfHandle, y - halfHandle, handleSize, handleSize);
    }
    ctx.restore();
  }
}
