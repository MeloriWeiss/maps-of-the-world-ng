/** Единый список языков; названия отображаются на соответствующем языке. */
export const APP_LANGUAGES = [
  { id: 'ru', label: 'Русский' },
  { id: 'en', label: 'English' },
] as const;

/** Основной язык и резервный словарь приложения. */
export const DEFAULT_LANGUAGE = APP_LANGUAGES[0].id;
