import { LEGAL_DOCUMENT_KEYS } from '@wm/shared/legal';
import type { LegalDocumentKey } from '@wm/shared/legal';

/** Представление типов документа; серверная логика от этих подписей не зависит. */
export const LEGAL_DOCUMENT_TYPES = [
  {
    key: LEGAL_DOCUMENT_KEYS.personalDataProcessing,
    label: 'Обработка ПД',
    title: 'Согласие на обработку персональных данных',
    action: 'Даю согласие',
  },
  {
    key: LEGAL_DOCUMENT_KEYS.termsOfUse,
    label: 'Пользовательское соглашение',
    title: 'Пользовательское соглашение',
    action: 'Принимаю соглашение',
  },
] as const;

/** Получает подписи для известного ключа без проверок конкретного типа в компонентах. */
export function documentPresentation(key: LegalDocumentKey) {
  return (
    LEGAL_DOCUMENT_TYPES.find((type) => type.key === key) ??
    LEGAL_DOCUMENT_TYPES[0]
  );
}
