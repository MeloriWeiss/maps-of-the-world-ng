import type { TranslationLoaders } from '@wm/shared/i18n';
import type { WORKSHOP_RU } from './workshop.ru';

/** Реестр динамических импортов словарей раздела; тексты не попадают в модуль регистрации. */
export const WORKSHOP_TRANSLATIONS = {
  ru: () => import('./workshop.ru').then((module) => module.WORKSHOP_RU),
  en: () => import('./workshop.en').then((module) => module.WORKSHOP_EN),
} satisfies TranslationLoaders<keyof typeof WORKSHOP_RU>;
