import type { TranslationLoaders } from '@wm/shared/i18n';
import type { SURVEYS_RU } from './surveys.ru';

/** Ленивые словари публичной формы и административного конструктора. */
export const SURVEYS_TRANSLATIONS = {
  ru: () => import('./surveys.ru').then((m) => m.SURVEYS_RU),
  en: () => import('./surveys.en').then((m) => m.SURVEYS_EN),
} satisfies TranslationLoaders<keyof typeof SURVEYS_RU>;
