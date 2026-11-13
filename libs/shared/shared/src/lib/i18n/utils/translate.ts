import { APP_LANGUAGES, DEFAULT_LANGUAGE } from '../consts/languages';
import type {
  AppLanguage,
  LoadedTranslationDictionary,
  TranslationParams,
} from '../interfaces/translation';

/** Проверяет внешний выбор языка, не дублируя список в потребителях. */
export function isAppLanguage(value: unknown): value is AppLanguage {
  return APP_LANGUAGES.some((language) => language.id === value);
}

/**
 * Получает сообщение из словаря домена, подставляя {{name}} как обычный текст.
 *
 * При отсутствии перевода использует основной язык, затем сам ключ.
 * Неизвестные параметры остаются в сообщении; HTML не интерпретируется.
 */
export function translate<Key extends string>(
  key: Key,
  dictionary: LoadedTranslationDictionary<Key>,
  language: AppLanguage,
  params: TranslationParams = {},
): string {
  const message =
    dictionary[language]?.[key] ?? dictionary[DEFAULT_LANGUAGE]?.[key] ?? key;

  return message.replace(
    /\{\{\s*(\w+)\s*\}\}/g,
    (placeholder: string, name: string) => {
      const value = params[name];

      return value === undefined ? placeholder : String(value);
    },
  );
}
