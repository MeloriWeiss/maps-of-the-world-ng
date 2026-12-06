import { worldGenerationLimits } from '@wm/shared/workshop';
import type { WorldGenerationConfig } from '@wm/shared/workshop';
import type { WorldGeography } from '../interfaces/world-geography';
import {
  WORLD_DETAIL,
  WORLD_GRID_COLUMNS,
  WORLD_GRID_ROWS,
} from '../consts/world-generation';
import {
  coordinateRandom,
  hashSeed,
  mulberry32,
} from '../../services/utils/seeded-random';

/** Плавный воспроизводимый шум без зависимости от размеров текстур. */
function noise(x: number, y: number, seed: number) {
  const cellX = Math.floor(x);
  const cellY = Math.floor(y);
  const smooth = (value: number) => value * value * (3 - 2 * value);
  const u = smooth(x - cellX);
  const v = smooth(y - cellY);
  const sample = (dx: number, dy: number) =>
    coordinateRandom(seed, cellX + dx, cellY + dy)();
  const top = sample(0, 0) * (1 - u) + sample(1, 0) * u;
  const bottom = sample(0, 1) * (1 - u) + sample(1, 1) * u;
  return top * (1 - v) + bottom * v;
}

/**
 * Строит стартовую географию мира: материковые массы, леса и горные области.
 *
 * Доля суши определяется порогом поля высот. Число материков задаёт число
 * центров формирования суши: соединение и разделение берегов может изменить
 * фактическое число островов. Реки и климатическая модель сюда пока не входят.
 */
export function generateWorldGeography(
  config: WorldGenerationConfig,
): WorldGeography {
  const multiplier =
    config.algorithmVersion >= 2 ? WORLD_DETAIL.gridMultiplier : 1;
  const columns = WORLD_GRID_COLUMNS * multiplier;
  const rows = WORLD_GRID_ROWS * multiplier;
  const seed = hashSeed(config.seed);
  const random = mulberry32(seed);
  const centers = Array.from({ length: config.continents }, (_, index) => ({
    x:
      ((index + 0.5) / config.continents) * columns +
      (((random() - 0.5) * columns) / config.continents) * 0.6,
    y: rows * (0.3 + random() * 0.4),
  }));
  const heights: number[] = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const distance = Math.min(
        ...centers.map((center) =>
          Math.hypot(
            (x - center.x) / (columns / Math.sqrt(config.continents)),
            (y - center.y) / rows,
          ),
        ),
      );
      const edge =
        Math.min(x, y, columns - 1 - x, rows - 1 - y) / (12 * multiplier);
      heights.push(
        1 -
          distance * 1.5 +
          noise(x / (19 * multiplier), y / (19 * multiplier), seed) * 0.45 +
          noise(x / (6 * multiplier), y / (6 * multiplier), seed + 1) * 0.16 -
          Math.max(0, 1 - edge) * 2,
      );
    }
  }
  const sorted = [...heights].sort((a, b) => b - a);
  const threshold =
    sorted[Math.floor((sorted.length * config.landPercent) / 100)];
  const geography: WorldGeography = { columns, rows, land: [], markers: [] };
  for (let y = 0; y < rows; y++) {
    let start = -1;
    for (let x = 0; x <= columns; x++) {
      const land = x < columns && heights[y * columns + x] > threshold;
      if (land && start < 0) start = x;
      if (!land && start >= 0) {
        geography.land.push({ x: start, y, length: x - start });
        start = -1;
      }
      if (!land) continue;
      if (config.algorithmVersion !== 3 && (x % 2 || y % 2)) continue;
      const elevation = noise(x / 11, y / 11, seed + 2);
      const mountain = elevation > 0.67;
      const forest =
        noise(x / 15, y / 15, seed + 3) < config.forestPercent / 100;
      if (!mountain && !forest) continue;
      const markerRandom =
        config.version === 2 ? coordinateRandom(seed, x, y) : random;
      if (config.version === 2) {
        const density = mountain
          ? config.mountainDensity
          : config.forestDensity;
        if (
          markerRandom() >=
          density / worldGenerationLimits.densityPercent.max
        )
          continue;
      }
      geography.markers.push({
        x: x + 0.5 + (markerRandom() - 0.5) * 0.7,
        y: y + 0.5 + (markerRandom() - 0.5) * 0.7,
        role: mountain ? 'mountain' : 'forest',
        size: 0.8 + markerRandom() * 0.4,
      });
    }
  }
  return geography;
}
