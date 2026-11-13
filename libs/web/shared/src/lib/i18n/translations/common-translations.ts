import type { TranslationLoaders } from '@wm/shared/i18n';
import type { COMMON_RU } from './common.ru';

/** Реестр динамических импортов словарей раздела; тексты не попадают в модуль регистрации. */
export const COMMON_TRANSLATIONS = {
  ru: () => import('./common.ru').then((module) => module.COMMON_RU),
  en: () => import('./common.en').then((module) => module.COMMON_EN),
} satisfies TranslationLoaders<keyof typeof COMMON_RU>;
