import type { TranslationLoaders } from '@wm/shared/i18n';
import type { ADMIN_RU } from './admin.ru';

/** Реестр динамических импортов словарей раздела; тексты не попадают в модуль регистрации. */
export const ADMIN_TRANSLATIONS = {
  ru: () => import('./admin.ru').then((module) => module.ADMIN_RU),
  en: () => import('./admin.en').then((module) => module.ADMIN_EN),
} satisfies TranslationLoaders<keyof typeof ADMIN_RU>;
