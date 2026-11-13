import type { TranslationLoaders } from '@wm/shared/i18n';
import type { PROFILE_RU } from './profile.ru';

/** Реестр динамических импортов словарей раздела; тексты не попадают в модуль регистрации. */
export const PROFILE_TRANSLATIONS = {
  ru: () => import('./profile.ru').then((module) => module.PROFILE_RU),
  en: () => import('./profile.en').then((module) => module.PROFILE_EN),
} satisfies TranslationLoaders<keyof typeof PROFILE_RU>;
