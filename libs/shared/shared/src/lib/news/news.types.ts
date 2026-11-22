/** Редактируемый текст новости. Тело хранится и отображается как обычный текст. */
export interface NewsDraft {
  title: string;
  slug: string;
  summary: string;
  body: string;
}

/** Публичный анонс; отметка прочтения не влияет на доступность. */
export interface NewsPreview {
  id: string;
  title: string;
  slug: string;
  summary: string;
  publishedAt: string | null;
  read: boolean;
}

/** Полный публичный текст без внутренних идентификаторов посетителей. */
export interface NewsArticle extends NewsPreview {
  body: string;
}

/** Статистика уникальных открытий. Гости учитываются по браузеру, аккаунты — по ID. */
export interface NewsViewCounts {
  total: number;
  accounts: number;
  guests: number;
}

/** Административное представление новости, включая черновики. */
export interface AdminNews extends NewsDraft {
  id: string;
  active: boolean;
  publishedAt: string | null;
  createdAt: string;
  views: NewsViewCounts;
}

/** Страница ленты с общим числом непрочитанных опубликованных новостей. */
export interface NewsPage<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  unreadCount: number;
}

/** Фильтры административной ленты; публичная использует только page. */
export interface NewsFilters {
  page?: number;
  search?: string;
  status?: 'all' | 'draft' | 'active' | 'inactive';
}
