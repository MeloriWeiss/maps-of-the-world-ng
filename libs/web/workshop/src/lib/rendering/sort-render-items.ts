/**
 * Стабильная сортировка слиянием с точками прерывания для очереди подготовки.
 * В отличие от Array.sort большой слой не занимает главный поток целиком.
 * Входной массив используется как рабочий буфер; результат сохраняет порядок равных элементов.
 */
export function* sortRenderItems<T>(
  items: T[],
  compare: (a: T, b: T) => number,
): Generator<void, T[], unknown> {
  let source = items;
  let target = new Array<T>(items.length);
  for (let width = 1; width < items.length; width *= 2) {
    for (let start = 0; start < items.length; start += width * 2) {
      const middle = Math.min(start + width, items.length);
      const end = Math.min(start + width * 2, items.length);
      let left = start;
      let right = middle;
      for (let index = start; index < end; index++) {
        if (
          right >= end ||
          (left < middle && compare(source[left], source[right]) <= 0)
        ) {
          target[index] = source[left++];
        } else {
          target[index] = source[right++];
        }
        yield;
      }
    }
    [source, target] = [target, source];
  }
  return source;
}
