import type {
  AppLanguage,
  LoadedTranslationDictionary,
  TranslationParams,
} from '@wm/shared/i18n';

/** Последнее вычисление pipe с реактивным доменным словарём из DI. */
export interface TranslationPipeCache {
  key: string;
  language: AppLanguage;
  dictionary: LoadedTranslationDictionary;
  params: TranslationParams | undefined;
  value: string;
}
