import { HttpClient, HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { LEGAL_DOCUMENT_KEYS } from '@wm/shared/legal';
import type {
  LegalDocumentKey,
  RestoreDocumentPublication,
  PublishedConsent,
  PublishConsent,
} from '@wm/shared/legal';
import { API_CONFIG, BYPASS_GLOBAL_ERROR } from '../../shared';

/** HTTP-ресурс согласия; не проверяет доступ пользователя к остальным функциям сервиса. */
@Injectable({ providedIn: 'root' })
export class ConsentDocumentsApiService {
  readonly #http = inject(HttpClient);
  readonly #base = `${inject(API_CONFIG).baseUrl}consent-documents`;

  current(key: LegalDocumentKey = LEGAL_DOCUMENT_KEYS.personalDataProcessing) {
    return this.#http.get<PublishedConsent | null>(
      `${this.#base}/${key}`,
      this.#options(),
    );
  }
  version(
    id: number,
    key: LegalDocumentKey = LEGAL_DOCUMENT_KEYS.personalDataProcessing,
  ) {
    return this.#http.get<PublishedConsent>(
      `${this.#base}/${key}/versions/${id}`,
      this.#options(),
    );
  }
  versions(key: LegalDocumentKey = LEGAL_DOCUMENT_KEYS.personalDataProcessing) {
    return this.#http.get<PublishedConsent[]>(
      `${this.#base}/${key}/versions`,
      this.#options(),
    );
  }
  publish(
    draft: PublishConsent,
    key: LegalDocumentKey = LEGAL_DOCUMENT_KEYS.personalDataProcessing,
  ) {
    return this.#http.post<PublishedConsent>(
      `${this.#base}/${key}/versions`,
      draft,
      this.#options(),
    );
  }
  decide(
    id: number,
    accepted: boolean,
    key: LegalDocumentKey = LEGAL_DOCUMENT_KEYS.personalDataProcessing,
  ) {
    return this.#http.post<{ versionId: number }>(
      `${this.#base}/${key}/versions/${id}/decisions`,
      { accepted },
      this.#options(),
    );
  }
  restore(request: RestoreDocumentPublication, key: LegalDocumentKey) {
    return this.#http.put<PublishedConsent>(
      `${this.#base}/${key}/publication`,
      request,
      this.#options(),
    );
  }
  #options() {
    return { context: new HttpContext().set(BYPASS_GLOBAL_ERROR, true) };
  }
}
