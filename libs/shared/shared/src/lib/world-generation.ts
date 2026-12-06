/** Назначения изображений при оформлении сгенерированного мира. */
export type WorldTextureRole = 'water' | 'land' | 'forest' | 'mountain';

/** Общие ограничения рецепта для API, формы и HTML-полей. */
export const worldGenerationLimits = {
  seedMaxLength: 120,
  width: { min: 4000, max: 192000 },
  landPercent: { min: 10, max: 70 },
  continents: { min: 1, max: 8 },
  forestPercent: { min: 0, max: 100 },
  textureScale: { min: 0.05, max: 2000 },
  textureVariants: 32,
  densityPercent: { min: 25, max: 400 },
} as const;

/** Ссылка на существующую текстуру; размеры задаются в координатах карты. */
export interface WorldTextureAssignment {
  textureId: string;
  name: string;
  scale: number;
  aspectRatio: number;
}

/** Общая география рецептов; старые версии сохраняют собственный алгоритм. */
interface WorldGenerationBase {
  seed: string;
  width: number;
  landPercent: number;
  continents: number;
  forestPercent: number;
}

/** Сохранённый формат с одной текстурой на тип местности. */
export interface LegacyWorldGenerationConfig extends WorldGenerationBase {
  version: 1;
  algorithmVersion: 1 | 2;
  textures: Partial<Record<WorldTextureRole, WorldTextureAssignment>>;
}

/** Новый рецепт: варианты изображений и плотность объектов задаются независимо. */
export interface MultiTextureWorldGenerationConfig extends WorldGenerationBase {
  version: 2;
  algorithmVersion: 3;
  forestDensity: number;
  mountainDensity: number;
  textures: Partial<Record<WorldTextureRole, WorldTextureAssignment[]>>;
}

/** Версии формата и алгоритма позволяют читать старые карты без изменения результата. */
export type WorldGenerationConfig =
  | LegacyWorldGenerationConfig
  | MultiTextureWorldGenerationConfig;

/** Нормализует назначение для потребителей, не изменяя сохранённый рецепт. */
export function worldTextureVariants(
  selection: WorldTextureAssignment | WorldTextureAssignment[] | undefined,
): WorldTextureAssignment[] {
  return selection ? (Array.isArray(selection) ? selection : [selection]) : [];
}

/** Проверяет одну ссылку и параметры изображения без доступа к каталогу. */
function isWorldTextureAssignment(
  value: unknown,
): value is WorldTextureAssignment {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return (
    'textureId' in value &&
    typeof value.textureId === 'string' &&
    !!value.textureId &&
    value.textureId.length <= 80 &&
    'name' in value &&
    typeof value.name === 'string' &&
    value.name.length <= 200 &&
    'scale' in value &&
    typeof value.scale === 'number' &&
    Number.isFinite(value.scale) &&
    value.scale >= worldGenerationLimits.textureScale.min &&
    value.scale <= worldGenerationLimits.textureScale.max &&
    'aspectRatio' in value &&
    typeof value.aspectRatio === 'number' &&
    Number.isFinite(value.aspectRatio) &&
    value.aspectRatio >= 0.01 &&
    value.aspectRatio <= 100
  );
}

/** Проверяет JSON из API перед передачей настроек генератору и форме. */
export function isWorldGenerationConfig(
  value: unknown,
): value is WorldGenerationConfig {
  if (!value || typeof value !== 'object') return false;
  if (!('version' in value) || (value.version !== 1 && value.version !== 2))
    return false;
  if (
    !('algorithmVersion' in value) ||
    (value.version === 1
      ? value.algorithmVersion !== 1 && value.algorithmVersion !== 2
      : value.algorithmVersion !== 3)
  )
    return false;
  if (
    !('seed' in value) ||
    typeof value.seed !== 'string' ||
    !value.seed.trim() ||
    value.seed.length > worldGenerationLimits.seedMaxLength
  )
    return false;
  const ranges = [
    ['width', worldGenerationLimits.width.min, worldGenerationLimits.width.max],
    [
      'landPercent',
      worldGenerationLimits.landPercent.min,
      worldGenerationLimits.landPercent.max,
    ],
    [
      'continents',
      worldGenerationLimits.continents.min,
      worldGenerationLimits.continents.max,
    ],
    [
      'forestPercent',
      worldGenerationLimits.forestPercent.min,
      worldGenerationLimits.forestPercent.max,
    ],
  ] as const;
  for (const [key, min, max] of ranges) {
    const number: unknown = Reflect.get(value, key);
    if (
      typeof number !== 'number' ||
      !Number.isInteger(number) ||
      number < min ||
      number > max
    )
      return false;
  }
  if (
    !('textures' in value) ||
    !value.textures ||
    typeof value.textures !== 'object' ||
    Array.isArray(value.textures)
  )
    return false;
  if (value.version === 2) {
    for (const key of ['forestDensity', 'mountainDensity']) {
      const density: unknown = Reflect.get(value, key);
      if (
        typeof density !== 'number' ||
        !Number.isInteger(density) ||
        density < worldGenerationLimits.densityPercent.min ||
        density > worldGenerationLimits.densityPercent.max
      )
        return false;
    }
  }
  const roles: readonly string[] = ['water', 'land', 'forest', 'mountain'];
  for (const [role, selection] of Object.entries(value.textures)) {
    if (!roles.includes(role)) return false;
    if (value.version === 1) {
      if (!isWorldTextureAssignment(selection)) return false;
      continue;
    }
    if (
      !Array.isArray(selection) ||
      selection.length > worldGenerationLimits.textureVariants
    )
      return false;
    const ids = new Set<string>();
    for (const texture of selection) {
      if (!isWorldTextureAssignment(texture) || ids.has(texture.textureId))
        return false;
      ids.add(texture.textureId);
    }
  }
  return true;
}
