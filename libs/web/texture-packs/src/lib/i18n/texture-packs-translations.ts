import type { TranslationLoaders } from '@wm/shared/i18n';
import type { TEXTURE_PACKS_RU } from './texture-packs.ru';

/** Реестр динамических импортов словарей раздела; тексты не попадают в модуль регистрации. */
export const TEXTURE_PACKS_TRANSLATIONS = {
  ru: () =>
    import('./texture-packs.ru').then((module) => module.TEXTURE_PACKS_RU),
  en: () =>
    import('./texture-packs.en').then((module) => module.TEXTURE_PACKS_EN),
} satisfies TranslationLoaders<keyof typeof TEXTURE_PACKS_RU>;
