import type { APP_LANGUAGES } from '../consts/languages';

/** Поддерживаемый язык, выводимый из единого списка конфигурации. */
export type AppLanguage = (typeof APP_LANGUAGES)[number]['id'];

/** Полный набор словарей домена с одинаковыми ключами во всех языках. */
export type TranslationDictionary<Key extends string = string> = Readonly<
  Record<AppLanguage, Readonly<Record<Key, string>>>
>;

/** Именованные значения для подстановки в сообщение вида {{name}}. */
export type TranslationParams = Readonly<Record<string, string | number>>;

/** Словари, уже загруженные для части поддерживаемых языков. */
export type LoadedTranslationDictionary<Key extends string = string> = Partial<
  TranslationDictionary<Key>
>;

/** Типизированные загрузчики: отдельный модуль для каждого поддерживаемого языка. */
export type TranslationLoaders<Key extends string = string> = Readonly<
  Record<AppLanguage, () => Promise<Readonly<Record<Key, string>>>>
>;
