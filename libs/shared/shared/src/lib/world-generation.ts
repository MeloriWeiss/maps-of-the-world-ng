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
} as const;

/** Ссылка на существующую текстуру; размеры задаются в координатах карты. */
export interface WorldTextureAssignment {
  textureId: string;
  name: string;
  scale: number;
  aspectRatio: number;
}

/** Последний рецепт мира. Версия алгоритма необходима для воспроизводимости seed. */
export interface WorldGenerationConfig {
  version: 1;
  algorithmVersion: 1 | 2;
  seed: string;
  width: number;
  landPercent: number;
  continents: number;
  forestPercent: number;
  textures: Partial<Record<WorldTextureRole, WorldTextureAssignment>>;
}

/** Проверяет JSON из API перед передачей настроек генератору и форме. */
export function isWorldGenerationConfig(
  value: unknown,
): value is WorldGenerationConfig {
  if (!value || typeof value !== 'object') return false;
  if (!('version' in value) || value.version !== 1) return false;
  if (
    !('algorithmVersion' in value) ||
    (value.algorithmVersion !== 1 && value.algorithmVersion !== 2)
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
  const roles: readonly string[] = ['water', 'land', 'forest', 'mountain'];
  for (const [role, texture] of Object.entries(value.textures)) {
    if (!roles.includes(role) || !texture || typeof texture !== 'object')
      return false;
    if (
      !('textureId' in texture) ||
      typeof texture.textureId !== 'string' ||
      texture.textureId.length > 80 ||
      !texture.textureId
    )
      return false;
    if (
      !('name' in texture) ||
      typeof texture.name !== 'string' ||
      texture.name.length > 200
    )
      return false;
    if (
      !('scale' in texture) ||
      typeof texture.scale !== 'number' ||
      !Number.isFinite(texture.scale) ||
      texture.scale < worldGenerationLimits.textureScale.min ||
      texture.scale > worldGenerationLimits.textureScale.max
    )
      return false;
    if (
      !('aspectRatio' in texture) ||
      typeof texture.aspectRatio !== 'number' ||
      !Number.isFinite(texture.aspectRatio) ||
      texture.aspectRatio < 0.01 ||
      texture.aspectRatio > 100
    )
      return false;
  }
  return true;
}
