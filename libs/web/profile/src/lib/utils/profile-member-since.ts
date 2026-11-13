import type { AppLanguage } from '@wm/shared/i18n';

/**
 * Формирует подпись месяца и года регистрации в локальном часовом поясе.
 * Пустая дата означает, что сводка профиля ещё не загружена.
 */
export function formatProfileMemberSince(
  createdAt: string,
  language: AppLanguage = 'ru',
): string {
  if (!createdAt) return '';

  const date = new Date(createdAt);

  return new Intl.DateTimeFormat(language === 'ru' ? 'ru-RU' : 'en-US', {
    month: 'long',
    year: 'numeric',
  }).format(date);
}
