import type { TranslationLoaders } from '@wm/shared/i18n';
import type { MAPS_RU } from './maps.ru';

/** Реестр динамических импортов словарей раздела; тексты не попадают в модуль регистрации. */
export const MAPS_TRANSLATIONS = {
  ru: () => import('./maps.ru').then((module) => module.MAPS_RU),
  en: () => import('./maps.en').then((module) => module.MAPS_EN),
} satisfies TranslationLoaders<keyof typeof MAPS_RU>;
