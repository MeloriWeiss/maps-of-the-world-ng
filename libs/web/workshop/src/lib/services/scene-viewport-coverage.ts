import { intersectsBounds, WorldBounds } from '@wm/shared/workshop';
import { WORKSHOP_STREAMING } from '../consts/workshop-streaming';
import { uncoveredSceneBounds } from './utils/uncovered-scene-bounds';

/**
 * Ограниченный кэш полноты геометрии: область полностью известна только на своём LOD.
 * Не хранит фигуры и не подменяет полноту страниц, необходимую для сохранения.
 */
export class SceneViewportCoverage {
  #areas: { bounds: WorldBounds; bucket: number }[] = [];

  covers(bounds: WorldBounds, bucket: number) {
    return (
      uncoveredSceneBounds(
        bounds,
        this.#areas
          .filter((area) => area.bucket === bucket)
          .map((area) => area.bounds),
      ).length === 0
    );
  }

  add(bounds: WorldBounds, bucket: number) {
    this.#areas.push({ bounds, bucket });
    if (this.#areas.length > WORKSHOP_STREAMING.coveredAreas)
      this.#areas.shift();
  }

  /** Выгрузка страницы делает неполными затронутые области на всех масштабах. */
  forget(bounds: WorldBounds) {
    this.#areas = this.#areas.filter(
      (area) => !intersectsBounds(area.bounds, bounds),
    );
  }

  clear() {
    this.#areas = [];
  }
}
