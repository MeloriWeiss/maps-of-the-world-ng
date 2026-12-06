/** Сводные границы и число частей логического объекта. Совместимы с результатом Prisma groupBy. */
export interface ObjectPartAggregate {
  objectId: string;
  _min: { minX: number | null; minY: number | null };
  _max: { maxX: number | null; maxY: number | null };
  _count: { _all: number };
}
