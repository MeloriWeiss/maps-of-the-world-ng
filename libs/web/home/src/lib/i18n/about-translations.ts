import type { TranslationLoaders } from '@wm/shared/i18n';
import type { ABOUT_RU } from './about.ru';

/** Реестр динамических импортов словарей раздела; тексты не попадают в модуль регистрации. */
export const ABOUT_TRANSLATIONS = {
  ru: () => import('./about.ru').then((module) => module.ABOUT_RU),
  en: () => import('./about.en').then((module) => module.ABOUT_EN),
} satisfies TranslationLoaders<keyof typeof ABOUT_RU>;
