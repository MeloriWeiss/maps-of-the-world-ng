import type { WorldBounds } from '@wm/shared/workshop';
import type { Shape } from '../shapes';
import { WORKSHOP_RENDERING } from '../consts/workshop-rendering';

/** Добавляет к геометрии запас под сглаживание и тень при локальном восстановлении фона. */
export function shapeInteractionBounds(
  shape: Shape,
  zoom: number,
): WorldBounds {
  const bounds = shape.getBounds();
  const padding =
    (WORKSHOP_RENDERING.tilePadding +
      (shape.shadowBlur ?? 0) * 2 +
      Math.max(
        Math.abs(shape.shadowOffsetX ?? 0),
        Math.abs(shape.shadowOffsetY ?? 0),
      )) /
    zoom;
  return {
    x: bounds.x - padding,
    y: bounds.y - padding,
    width: bounds.width + padding * 2,
    height: bounds.height + padding * 2,
  };
}

/**
 * Удерживает фон жеста в экранном растре, а изменяемые фигуры рисует напрямую.
 * Исходная область фигур восстанавливается из геометрии один раз при начале жеста.
 * Во время преобразования фигуры временно показываются поверх остальных объектов;
 * после подготовки обычных тайлов восстанавливается порядок слоёв сцены.
 */
export class ShapeInteractionLayer {
  readonly #canvas = document.createElement('canvas');
  readonly #shapes: readonly Shape[];
  readonly #viewport: WorldBounds;
  readonly #zoom: number;
  readonly #originalAreas: readonly WorldBounds[];
  finishedRasterVersion: number | null = null;

  /** Завершённый жест ждёт подготовки тайлов конкретной версии сцены. */
  get finishing() {
    return this.finishedRasterVersion !== null;
  }

  /** Области исходного изображения, которые нельзя брать из устаревшего обзора. */
  get originalAreas(): readonly WorldBounds[] {
    return this.#originalAreas;
  }

  /** Исходная и конечная области, чьи старые растры больше нельзя показывать. */
  changedAreas() {
    return [
      ...this.#originalAreas,
      ...this.#shapes.map((shape) => shapeInteractionBounds(shape, this.#zoom)),
    ];
  }

  constructor(
    shapes: readonly Shape[],
    viewport: WorldBounds,
    zoom: number,
    originalAreas: readonly WorldBounds[],
    drawBackground: (ctx: CanvasRenderingContext2D) => void,
    restore: (ctx: CanvasRenderingContext2D) => void,
  ) {
    this.#shapes = [...shapes];
    this.#viewport = { ...viewport };
    this.#zoom = zoom;
    this.#originalAreas = [...originalAreas];
    this.#canvas.width = Math.max(1, Math.ceil(viewport.width * zoom));
    this.#canvas.height = Math.max(1, Math.ceil(viewport.height * zoom));
    const ctx = this.#canvas.getContext('2d');
    if (!ctx) throw new Error('Контекст редактирования фигуры недоступен');
    ctx.setTransform(zoom, 0, 0, zoom, -viewport.x * zoom, -viewport.y * zoom);
    drawBackground(ctx);
    this.#restoreOriginalArea(ctx, restore);
  }

  /** Проверяет, покрывает ли снимок всю текущую камеру без дополнительной подложки. */
  matches(viewport: WorldBounds, zoom: number) {
    return (
      zoom === this.#zoom &&
      viewport.x === this.#viewport.x &&
      viewport.y === this.#viewport.y &&
      viewport.width === this.#viewport.width &&
      viewport.height === this.#viewport.height
    );
  }

  /** Один растровый фон и только изменяемые фигуры вместо подготовки всей сцены. */
  draw(ctx: CanvasRenderingContext2D, zoom = this.#zoom) {
    const area = this.#viewport;
    ctx.drawImage(this.#canvas, area.x, area.y, area.width, area.height);
    for (const shape of this.#shapes)
      if (shape.isVisibleAtZoom(zoom)) shape.render(ctx);
  }

  /** Явно освобождает экранный растр после передачи изображения обычным тайлам. */
  destroy() {
    this.#canvas.width = 0;
    this.#canvas.height = 0;
  }

  #restoreOriginalArea(
    ctx: CanvasRenderingContext2D,
    restore: (ctx: CanvasRenderingContext2D) => void,
  ) {
    ctx.save();
    ctx.beginPath();
    for (const area of this.#originalAreas) {
      ctx.rect(area.x, area.y, area.width, area.height);
    }
    ctx.clip();
    ctx.clearRect(
      this.#viewport.x,
      this.#viewport.y,
      this.#viewport.width,
      this.#viewport.height,
    );
    restore(ctx);
    ctx.restore();
  }
}
