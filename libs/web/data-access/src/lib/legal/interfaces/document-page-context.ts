import type { LegalDocumentKey } from '@wm/shared/legal';

/** null versionId означает создание новой редакции; sourceId выбирает основу черновика. */
export interface DocumentPageContext {
  key: LegalDocumentKey;
  versionId: string | null;
  sourceId: string | null;
}
