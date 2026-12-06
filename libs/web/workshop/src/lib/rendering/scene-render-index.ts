import {
  intersectsBounds,
  mapChunkSize,
  WorldBounds,
} from '@wm/shared/workshop';
import { GraphNode, ShapeNode } from '../nodes';
import { WORKSHOP_RENDERING } from '../consts/workshop-rendering';
import type { IndexedRenderShape } from '../interfaces/workshop-rendering';
import { sortRenderItems } from './sort-render-items';

/**
 * Индекс загруженной геометрии в порядке наложения. Не хранит сериализованные копии фигур.
 * Построение и поиск возвращают управление очереди между объектами и ячейками.
 */
export class SceneRenderIndex {
  #entries: IndexedRenderShape[] = [];
  #cells = new Map<string, IndexedRenderShape[]>();
  #large: IndexedRenderShape[] = [];

  clear() {
    this.#entries = [];
    this.#cells.clear();
    this.#large = [];
  }

  /** Перестраивает индекс после изменения геометрии, но не после движения камеры. */
  *rebuild(root: GraphNode): Generator<void, void, unknown> {
    this.clear();
    const stack = [root];
    while (stack.length) {
      const node = stack.pop();
      if (!node || !node.visible) {
        yield;
        continue;
      }
      if (!(node instanceof ShapeNode)) {
        const children = yield* sortRenderItems(
          [...node.children],
          (a, b) => a.zIndex - b.zIndex,
        );
        for (let index = children.length - 1; index >= 0; index--) {
          stack.push(children[index]);
          yield;
        }
        continue;
      }

      const entry = {
        shape: node.shape,
        bounds: node.shape.getBounds(),
        order: this.#entries.length,
      };
      this.#entries.push(entry);
      const { left, top, right, bottom } = this.#range(entry.bounds);
      if (
        (right - left + 1) * (bottom - top + 1) >
        WORKSHOP_RENDERING.maxShapeCells
      ) {
        this.#large.push(entry);
        yield;
        continue;
      }
      for (let y = top; y <= bottom; y++) {
        for (let x = left; x <= right; x++) {
          const key = `${x}:${y}`;
          const cell = this.#cells.get(key) ?? [];
          cell.push(entry);
          this.#cells.set(key, cell);
          yield;
        }
      }
    }
  }

  /**
   * Находит видимые на масштабе фигуры, не обходя пустые ячейки огромного мира.
   * Правило детализации принадлежит фигуре, а не слою или внешней таблице типов.
   */
  *query(
    bounds: WorldBounds,
    zoom: number,
  ): Generator<void, IndexedRenderShape[], unknown> {
    const found = new Set<IndexedRenderShape>();
    const visited = new Set<IndexedRenderShape>();
    const { left, top, right, bottom } = this.#range(bounds);
    const accept = (entry: IndexedRenderShape) => {
      if (visited.has(entry)) return;
      visited.add(entry);
      if (
        intersectsBounds(entry.bounds, bounds) &&
        entry.shape.isVisibleAtZoom(zoom, entry.bounds)
      ) {
        found.add(entry);
      }
    };

    if (
      (right - left + 1) * (bottom - top + 1) >
      WORKSHOP_RENDERING.maxQueryCells
    ) {
      for (const entry of this.#entries) {
        accept(entry);
        yield;
      }
    } else {
      for (const entry of this.#large) {
        accept(entry);
        yield;
      }
      for (let y = top; y <= bottom; y++) {
        for (let x = left; x <= right; x++) {
          for (const entry of this.#cells.get(`${x}:${y}`) ?? []) {
            accept(entry);
            yield;
          }
          yield;
        }
      }
    }
    return yield* sortRenderItems([...found], (a, b) => a.order - b.order);
  }

  #range(bounds: WorldBounds) {
    return {
      left: Math.floor(bounds.x / mapChunkSize),
      top: Math.floor(bounds.y / mapChunkSize),
      right: Math.floor((bounds.x + bounds.width) / mapChunkSize),
      bottom: Math.floor((bounds.y + bounds.height) / mapChunkSize),
    };
  }
}
