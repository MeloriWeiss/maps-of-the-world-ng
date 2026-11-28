/** Краткая редакция для уведомления; полный текст не увеличивает ответ users/me. */
export interface ConsentVersionSummary {
  id: number;
  version: string;
  title: string;
}

/** Неизменяемый опубликованный текст. Дата относится к сохранению редакции на сервере. */
export interface PublishedConsent extends ConsentVersionSummary {
  body: string;
  bodyHash: string;
  createdAt: string;
}

/** Новая редакция публикуется только поверх той, которую редактировал администратор. */
export interface PublishConsent {
  baseVersionId: number;
  version: string;
  title: string;
  body: string;
}

/** Отказ от новой редакции не является отзывом ранее выданного согласия. */
export interface ConsentDecision {
  accepted: boolean;
}
import type { LegalDocumentKey } from '../consts/document-keys';

/** Предложение конкретного документа; принятие разных типов фиксируется раздельно. */
export interface LegalDocumentSummary extends ConsentVersionSummary {
  documentKey: LegalDocumentKey;
}

/** Возврат архивной редакции с защитой от параллельного изменения публикации. */
export interface RestoreDocumentPublication {
  baseVersionId: number;
  documentVersionId: number;
}
