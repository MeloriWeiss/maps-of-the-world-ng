import { intersectsBounds } from '@wm/shared/workshop';
import type { WorldBounds } from '@wm/shared/workshop';
import { GraphNode, ShapeNode } from '../nodes';
import type { IndexedRenderShape } from '../interfaces/workshop-rendering';
import { unionBounds } from '../services/utils/workshop-chunk-geometry';

/**
 * Один раз собирает геометрию локальной правки и восстанавливает её в готовых растрах.
 * Сохраняет порядок слоёв; набор используется для всех масштабов кэша без повторного обхода карты.
 */
export class SceneRegionRenderer {
  readonly #entries: IndexedRenderShape[] = [];

  constructor(
    root: GraphNode,
    regions: readonly WorldBounds[],
    excluded: ReadonlySet<string> = new Set(),
  ) {
    if (!regions.length) return;
    const affected = regions.reduce(unionBounds);
    const stack = [root];
    while (stack.length) {
      const node = stack.pop();
      if (!node || !node.visible) continue;
      if (node instanceof ShapeNode) {
        if (excluded.has(node.shape.id)) continue;
        const bounds = node.shape.getBounds();
        if (intersectsBounds(bounds, affected))
          this.#entries.push({
            shape: node.shape,
            bounds,
            order: this.#entries.length,
          });
        continue;
      }
      const children = [...node.children].sort((a, b) => a.zIndex - b.zIndex);
      for (let index = children.length - 1; index >= 0; index--)
        stack.push(children[index]);
    }
  }

  /** Рисует только локальных кандидатов в уже настроенный и обрезанный контекст тайла. */
  draw(ctx: CanvasRenderingContext2D, bounds: WorldBounds, zoom: number) {
    for (const entry of this.#entries)
      if (
        intersectsBounds(entry.bounds, bounds) &&
        entry.shape.isVisibleAtZoom(zoom, entry.bounds)
      )
        entry.shape.render(ctx);
  }
}
