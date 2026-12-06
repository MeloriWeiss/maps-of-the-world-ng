import type { WorldTextureAssignment } from '@wm/shared/workshop';
import type { WorldLandRun, WorldMarker } from '../interfaces/world-geography';
import type {
  WorldMarkerPlacement,
  WorldSurfaceRun,
} from '../interfaces/world-texture-placement';
import { WORLD_SURFACE_PATCH_SIZE } from '../consts/world-generation';
import { coordinateRandom } from '../../services/utils/seeded-random';

/** Выбор привязан к месту и seed, а не к порядку обхода или загрузки изображений. */
function selectVariant(
  variants: WorldTextureAssignment[],
  seed: number,
  x: number,
  y: number,
) {
  const random = coordinateRandom(seed, x, y);
  return variants[Math.floor(random() * variants.length)];
}

/** Делит мазок по областям вариантов; соседние одинаковые участки объединяет обратно. */
export function worldSurfaceRuns(
  run: WorldLandRun,
  variants: WorldTextureAssignment[],
  seed: number,
): WorldSurfaceRun[] {
  if (variants.length < 2) return [{ ...run, texture: variants[0] }];
  const result: WorldSurfaceRun[] = [];
  const end = run.x + run.length;
  for (let x = run.x; x < end; ) {
    const column = Math.floor(x / WORLD_SURFACE_PATCH_SIZE);
    const row = Math.floor(run.y / WORLD_SURFACE_PATCH_SIZE);
    const length = Math.min(end, (column + 1) * WORLD_SURFACE_PATCH_SIZE) - x;
    const texture = selectVariant(variants, seed, column, row);
    const previous = result[result.length - 1];
    if (previous && previous.texture?.textureId === texture.textureId)
      previous.length += length;
    else result.push({ x, y: run.y, length, texture });
    x += length;
  }
  return result;
}

/** Выбирает текстуру для каждого объекта, сохраняя независимость гор и деревьев. */
export function worldMarkerPlacements(
  markers: WorldMarker[],
  variants: WorldTextureAssignment[],
  seed: number,
): WorldMarkerPlacement[] {
  if (!variants.length) return [];
  return markers.map((marker) => {
    const texture = selectVariant(
      variants,
      seed,
      Math.floor(marker.x),
      Math.floor(marker.y),
    );
    return { texture, marker };
  });
}
