import type { LegalDocumentKey, PublishedConsent } from '@wm/shared/legal';

/** Редакция в общем списке: принадлежность типу и актуальность публикации. */
export interface DocumentListItem extends PublishedConsent {
  documentKey: LegalDocumentKey;
  typeLabel: string;
  current: boolean;
}
