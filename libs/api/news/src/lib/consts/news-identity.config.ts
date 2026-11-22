/** Изолированная cookie новостей; не собирает IP и fingerprint. */
export const NEWS_IDENTITY = {
  cookie: 'wm-news-visitor',
  maxAge: 365 * 24 * 60 * 60 * 1000,
  path: '/api/news',
  uuid: /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
} as const;
