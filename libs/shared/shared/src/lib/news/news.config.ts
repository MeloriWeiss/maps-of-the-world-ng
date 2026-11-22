/** Единые ограничения редактора и API новостей. */
export const NEWS_LIMITS = {
  title: 160,
  summary: 500,
  body: 50000,
  slug: 120,
  pageSize: 12,
  previewCount: 3,
  menuCount: 5,
  maxPage: 1000000,
} as const;

/** Человекочитаемый сегмент URL; после первой публикации остаётся неизменным. */
export const NEWS_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
