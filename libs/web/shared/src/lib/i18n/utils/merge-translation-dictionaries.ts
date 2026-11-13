import { APP_LANGUAGES } from '@wm/shared/i18n';
import type { AppLanguage, LoadedTranslationDictionary } from '@wm/shared/i18n';

/**
 * Дополняет родительские переводы отдельно для каждого поддерживаемого языка.
 * Ближайший словарь переопределяет совпадающие ключи. Исходные словари не меняются;
 * новый язык автоматически включается в объединение из общей конфигурации.
 */
export function mergeTranslationDictionaries(
  parent: LoadedTranslationDictionary | null,
  dictionary: LoadedTranslationDictionary,
): LoadedTranslationDictionary {
  const merged: Partial<Record<AppLanguage, Readonly<Record<string, string>>>> =
    {
      ...dictionary,
    };

  for (const { id } of APP_LANGUAGES) {
    merged[id] = { ...parent?.[id], ...dictionary[id] };
  }

  return merged;
}
