import type { TranslationLoaders } from '@wm/shared/i18n';
import type { MODS_RU } from './mods.ru';

/** Реестр динамических импортов словарей раздела; тексты не попадают в модуль регистрации. */
export const MODS_TRANSLATIONS = {
  ru: () => import('./mods.ru').then((module) => module.MODS_RU),
  en: () => import('./mods.en').then((module) => module.MODS_EN),
} satisfies TranslationLoaders<keyof typeof MODS_RU>;
