import type { TranslationLoaders } from '@wm/shared/i18n';
import type { NEWS_RU } from './news.ru';

/** Ленивые словари общих блоков, публичных страниц и административного редактора. */
export const NEWS_TRANSLATIONS = {
  ru: () => import('./news.ru').then((module) => module.NEWS_RU),
  en: () => import('./news.en').then((module) => module.NEWS_EN),
} satisfies TranslationLoaders<keyof typeof NEWS_RU>;
