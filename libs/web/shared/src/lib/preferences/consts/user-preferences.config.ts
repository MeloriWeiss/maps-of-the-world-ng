import type { Theme } from '../../interfaces/theme';

/** Поддерживаемые темы; идентификаторы сохраняются между посещениями. */
export const USER_PREFERENCE_THEMES = [
  { id: 'light', title: 'Светлая' },
  { id: 'dark', title: 'Темная' },
  { id: 'steampunk', title: 'Стимпанк' },
  { id: 'neon-sunset', title: 'Неоновый вечер' },
] as const satisfies readonly Theme[];

/** Системные предпочтения используются только до явного выбора пользователя. */
export const USER_PREFERENCE_MEDIA = {
  darkTheme: '(prefers-color-scheme: dark)',
  reducedMotion: '(prefers-reduced-motion: reduce)',
} as const;
