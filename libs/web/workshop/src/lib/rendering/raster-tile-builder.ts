import { WORKSHOP_RENDERING } from '../consts/workshop-rendering';
import type {
  RenderTile,
  RenderTileDescriptor,
} from '../interfaces/workshop-rendering';
import { SceneRenderIndex } from './scene-render-index';

/** Создаёт один растровый тайл, отдавая управление между отрисовками отдельных фигур. */
export class RasterTileBuilder {
  #index: SceneRenderIndex;

  constructor(index: SceneRenderIndex) {
    this.#index = index;
  }

  /** Незавершённый холст освобождается при отмене; готовый переходит во владение кэша. */
  *build(tile: RenderTileDescriptor): Generator<void, RenderTile, unknown> {
    const { level, zoom, bounds } = tile;
    const { tilePixels, tilePadding, levelsPerOctave } = WORKSHOP_RENDERING;
    const scale = 2 ** (level / levelsPerOctave);
    const padding = tilePadding / scale;
    const entries = yield* this.#index.query(
      {
        x: bounds.x - padding,
        y: bounds.y - padding,
        width: bounds.width + padding * 2,
        height: bounds.height + padding * 2,
      },
      zoom,
    );
    const canvas = document.createElement('canvas');
    canvas.width = tilePixels + tilePadding * 2;
    canvas.height = tilePixels + tilePadding * 2;
    let completed = false;
    try {
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Контекст тайла карты недоступен');
      ctx.setTransform(
        scale,
        0,
        0,
        scale,
        tilePadding - bounds.x * scale,
        tilePadding - bounds.y * scale,
      );
      for (const entry of entries) {
        entry.shape.render(ctx);
        yield;
      }
      completed = true;
      return { ...tile, canvas };
    } finally {
      if (!completed) {
        canvas.width = 0;
        canvas.height = 0;
      }
    }
  }
}
