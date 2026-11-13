import type { TranslationLoaders } from '@wm/shared/i18n';
import type { AUTH_RU } from './auth.ru';

/** Реестр динамических импортов словарей раздела; тексты не попадают в модуль регистрации. */
export const AUTH_TRANSLATIONS = {
  ru: () => import('./auth.ru').then((module) => module.AUTH_RU),
  en: () => import('./auth.en').then((module) => module.AUTH_EN),
} satisfies TranslationLoaders<keyof typeof AUTH_RU>;
