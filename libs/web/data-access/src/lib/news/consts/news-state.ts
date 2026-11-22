import { NEWS_LIMITS } from '@wm/shared/news';
import type { NewsPage } from '@wm/shared/news';

/** Создаёт независимую пустую страницу для каждого владельца состояния. */
export function emptyNewsPage<T>(): NewsPage<T> {
  return {
    items: [],
    total: 0,
    page: 1,
    pageSize: NEWS_LIMITS.pageSize,
    unreadCount: 0,
  };
}
