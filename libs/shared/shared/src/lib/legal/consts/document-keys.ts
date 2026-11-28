/** Стабильные ключи юридических ресурсов; не содержат текстов или текущих версий. */
export const LEGAL_DOCUMENT_KEYS = {
  personalDataProcessing: 'personal-data-processing',
  termsOfUse: 'terms-of-use',
} as const;

/** Допустимый тип документа в HTTP-контракте и публикациях. */
export type LegalDocumentKey =
  (typeof LEGAL_DOCUMENT_KEYS)[keyof typeof LEGAL_DOCUMENT_KEYS];

/** Проверяет тип документа без приведения произвольной строки к контракту. */
export function isLegalDocumentKey(value: string): value is LegalDocumentKey {
  return Object.values(LEGAL_DOCUMENT_KEYS).some((key) => key === value);
}
