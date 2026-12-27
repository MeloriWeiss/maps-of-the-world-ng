import { accountStorageKey, BROWSER_STORAGE_KEYS } from '../../shared';

/**
 * Формирует ключ черновика темы для текущего пользователя.
 * Сохраняет существующий формат, включая двойную точку перед ID темы,
 * чтобы ранее сохранённые черновики оставались доступны.
 */
export function forumDraftStorageKey(
  accountId: number | undefined,
  discussionId: number | null,
): string {
  return accountStorageKey(
    BROWSER_STORAGE_KEYS.local.forum.draftPrefix,
    accountId ?? 'undefined',
    `..${discussionId ?? 'new'}`,
  );
}
