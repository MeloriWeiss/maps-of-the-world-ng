import type {
  MultiTextureWorldGenerationConfig,
  WorldTextureRole,
  TextureKind,
} from '@wm/shared/workshop';

/** Ограниченная сетка не позволяет размеру мира увеличивать стоимость генерации. */
export const WORLD_GRID_COLUMNS = 160;
export const WORLD_GRID_ROWS = 100;

/** Назначения отделяют смысл географии от конкретных паков изображений. */
export const WORLD_TEXTURE_ROLES: readonly {
  role: WorldTextureRole;
  label: string;
  kind: TextureKind;
  defaultScale: number;
}[] = [
  { role: 'water', label: 'Вода', kind: 'SURFACE', defaultScale: 1 },
  { role: 'land', label: 'Суша', kind: 'SURFACE', defaultScale: 1 },
  { role: 'forest', label: 'Леса', kind: 'STAMP', defaultScale: 140 },
  { role: 'mountain', label: 'Горы', kind: 'STAMP', defaultScale: 240 },
];

/** Начальные значения формы; ID текстур никогда не зашиваются в код. */
export function createWorldGenerationConfig(): MultiTextureWorldGenerationConfig {
  return {
    version: 2,
    algorithmVersion: 3,
    forestDensity: 250,
    mountainDensity: 250,
    seed: crypto.randomUUID().slice(0, 8),
    width: 96000,
    landPercent: 35,
    continents: 5,
    forestPercent: 40,
    textures: {},
  };
}

/** Плотность детализации и пороги видимости относительно ширины мира. */
export const WORLD_DETAIL = {
  gridMultiplier: 2,
  countrySpacing: 13,
  citiesPerCountry: 4,
  buildingsPerCity: 12,
  countryScreenWidth: 2400,
  cityScreenWidth: 10000,
  terrainScreenWidth: 40000,
} as const;

/** Область выбора поверхностей ограничивает число мазков и не создаёт случайных полос по строкам. */
export const WORLD_SURFACE_PATCH_SIZE = 8;
