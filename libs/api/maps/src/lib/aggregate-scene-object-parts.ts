import type { ObjectPartRow } from './interfaces/map-scene-commit';
import type { ObjectPartAggregate } from './interfaces/object-part-aggregate';

/**
 * Собирает индекс первой ревизии из уже проверенных частей без повторного чтения БД.
 * Для существующей карты нужен groupBy в БД: там могут оставаться неизменённые части.
 */
export function aggregateSceneObjectParts(
  parts: readonly ObjectPartRow[],
): ObjectPartAggregate[] {
  const objects = new Map<string, ObjectPartAggregate>();
  for (const part of parts) {
    const current = objects.get(part.objectId);
    if (!current) {
      objects.set(part.objectId, {
        objectId: part.objectId,
        _min: { minX: part.minX, minY: part.minY },
        _max: { maxX: part.maxX, maxY: part.maxY },
        _count: { _all: 1 },
      });
      continue;
    }
    current._min.minX = Math.min(current._min.minX ?? part.minX, part.minX);
    current._min.minY = Math.min(current._min.minY ?? part.minY, part.minY);
    current._max.maxX = Math.max(current._max.maxX ?? part.maxX, part.maxX);
    current._max.maxY = Math.max(current._max.maxY ?? part.maxY, part.maxY);
    current._count._all += 1;
  }
  return [...objects.values()];
}
