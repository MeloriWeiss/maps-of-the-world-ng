import type { TranslationLoaders } from '@wm/shared/i18n';
import type { FORUM_RU } from './forum.ru';

/** Реестр динамических импортов словарей раздела; тексты не попадают в модуль регистрации. */
export const FORUM_TRANSLATIONS = {
  ru: () => import('./forum.ru').then((module) => module.FORUM_RU),
  en: () => import('./forum.en').then((module) => module.FORUM_EN),
} satisfies TranslationLoaders<keyof typeof FORUM_RU>;
