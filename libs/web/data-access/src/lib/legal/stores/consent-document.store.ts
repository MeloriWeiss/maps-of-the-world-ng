import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { LEGAL_DOCUMENT_KEYS } from '@wm/shared/legal';
import type { LegalDocumentKey, PublishedConsent } from '@wm/shared/legal';
import { ConsentDocumentsApiService } from '../services/consent-documents-api.service';
import { consentError } from '../utils/consent-error';

/** Загружает текущий документ или явно выбранную архивную редакцию без локальной подмены текста. */
@Injectable()
export class ConsentDocumentStore {
  readonly #api = inject(ConsentDocumentsApiService);
  readonly #destroy = inject(DestroyRef);
  readonly data = signal<PublishedConsent | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');
  #request = 0;

  load(
    versionParam?: string | null,
    key: LegalDocumentKey = LEGAL_DOCUMENT_KEYS.personalDataProcessing,
  ) {
    const id = versionParam ? Number(versionParam) : undefined;
    const request = ++this.#request;
    this.data.set(null);
    this.error.set('');
    if (id !== undefined && (!Number.isSafeInteger(id) || id < 1)) {
      this.error.set('Некорректный номер архивной редакции');
      this.loading.set(false);
      return;
    }
    this.loading.set(true);
    const source =
      id === undefined ? this.#api.current(key) : this.#api.version(id, key);
    source.pipe(takeUntilDestroyed(this.#destroy)).subscribe({
      next: (document) => {
        if (request !== this.#request) return;
        this.data.set(document);
        if (!document) this.error.set('Документ ещё не опубликован');
        this.loading.set(false);
      },
      error: (error: unknown) => {
        if (request !== this.#request) return;
        this.error.set(consentError(error));
        this.loading.set(false);
      },
    });
  }
}
