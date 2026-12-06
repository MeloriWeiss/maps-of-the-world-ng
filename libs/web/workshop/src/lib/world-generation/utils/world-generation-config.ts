import { worldTextureVariants } from '@wm/shared/workshop';
import { WORLD_TEXTURE_ROLES } from '../consts/world-generation';
import type {
  WorldGenerationConfig,
  MultiTextureWorldGenerationConfig,
} from '@wm/shared/workshop';

/** Готовит новый рецепт из сохранённого, не изменяя исходный JSON старой карты. */
export function normalizeWorldGenerationConfig(
  initial: WorldGenerationConfig,
  defaults: MultiTextureWorldGenerationConfig,
): MultiTextureWorldGenerationConfig {
  const textures: MultiTextureWorldGenerationConfig['textures'] = {};
  for (const { role } of WORLD_TEXTURE_ROLES) {
    const variants = worldTextureVariants(initial.textures[role]);
    if (variants.length) textures[role] = structuredClone(variants);
  }
  return {
    version: defaults.version,
    algorithmVersion: defaults.algorithmVersion,
    seed: initial.seed,
    width:
      initial.algorithmVersion === 1
        ? Math.max(initial.width, defaults.width)
        : initial.width,
    landPercent: initial.landPercent,
    continents: initial.continents,
    forestPercent: initial.forestPercent,
    forestDensity:
      initial.version === 2 ? initial.forestDensity : defaults.forestDensity,
    mountainDensity:
      initial.version === 2
        ? initial.mountainDensity
        : defaults.mountainDensity,
    textures,
  };
}

/** Выбор изображения и его масштаба не требуют повторного расчёта географии. */
export function sameWorldGeographySettings(
  a: MultiTextureWorldGenerationConfig,
  b: MultiTextureWorldGenerationConfig,
) {
  return (
    a.seed === b.seed &&
    a.width === b.width &&
    a.landPercent === b.landPercent &&
    a.continents === b.continents &&
    a.forestPercent === b.forestPercent &&
    a.forestDensity === b.forestDensity &&
    a.mountainDensity === b.mountainDensity
  );
}
