import type { WorldBounds } from '@wm/shared/workshop';

/** Возвращает только неизвестные части области, исключая объединение уже проверенных прямоугольников. */
export function uncoveredSceneBounds(
  target: WorldBounds,
  covered: readonly WorldBounds[],
) {
  let remaining = [target];
  for (const known of covered) {
    const next: WorldBounds[] = [];
    for (const area of remaining) {
      const left = Math.max(area.x, known.x);
      const top = Math.max(area.y, known.y);
      const right = Math.min(area.x + area.width, known.x + known.width);
      const bottom = Math.min(area.y + area.height, known.y + known.height);
      if (right <= left || bottom <= top) {
        next.push(area);
        continue;
      }
      if (top > area.y)
        next.push({
          x: area.x,
          y: area.y,
          width: area.width,
          height: top - area.y,
        });
      if (bottom < area.y + area.height)
        next.push({
          x: area.x,
          y: bottom,
          width: area.width,
          height: area.y + area.height - bottom,
        });
      if (left > area.x)
        next.push({
          x: area.x,
          y: top,
          width: left - area.x,
          height: bottom - top,
        });
      if (right < area.x + area.width)
        next.push({
          x: right,
          y: top,
          width: area.x + area.width - right,
          height: bottom - top,
        });
    }
    remaining = next;
    if (!remaining.length) return remaining;
  }
  return remaining;
}
