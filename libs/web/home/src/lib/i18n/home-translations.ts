import type { TranslationLoaders } from '@wm/shared/i18n';
import type { HOME_RU } from './ru';

/** Реестр динамических импортов словарей раздела; тексты не попадают в модуль регистрации. */
export const HOME_TRANSLATIONS = {
  ru: () => import('./ru').then((module) => module.HOME_RU),
  en: () => import('./en').then((module) => module.HOME_EN),
} satisfies TranslationLoaders<keyof typeof HOME_RU>;
