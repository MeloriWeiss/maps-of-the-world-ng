import type {
  WorldGenerationConfig,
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
export function createWorldGenerationConfig(): WorldGenerationConfig {
  return {
    version: 1,
    algorithmVersion: 1,
    seed: crypto.randomUUID().slice(0, 8),
    width: 16000,
    landPercent: 35,
    continents: 3,
    forestPercent: 40,
    textures: {},
  };
}
