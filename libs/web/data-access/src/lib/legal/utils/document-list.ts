import type { LegalDocumentKey, PublishedConsent } from '@wm/shared/legal';
import type { DocumentListItem } from '../interfaces/document-list-item';

/** Дополняет серверный архив метаданными списка, не изменяя опубликованные тексты. */
export function documentListItems(
  history: PublishedConsent[],
  current: PublishedConsent | null,
  documentKey: LegalDocumentKey,
  typeLabel: string,
): DocumentListItem[] {
  return history.map((item) => ({
    ...item,
    documentKey,
    typeLabel,
    current: current?.id === item.id,
  }));
}

/** Объединяет типы документов в общую хронологию, новые редакции идут первыми. */
export function sortDocumentList(
  groups: DocumentListItem[][],
): DocumentListItem[] {
  return groups
    .flat()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id);
}
