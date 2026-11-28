import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { forkJoin } from 'rxjs';
import { LEGAL_DOCUMENT_KEYS } from '@wm/shared/legal';
import type { PublishedConsent } from '@wm/shared/legal';
import { ConsentDocumentsApiService } from '../../legal/services/consent-documents-api.service';
import { consentError } from '../../legal/utils/consent-error';

/** Загружает обе редакции, принимаемые при регистрации; не подменяет отсутствующий текст локальной копией. */
@Injectable()
export class RegistrationDocumentsStore {
  readonly #api = inject(ConsentDocumentsApiService);
  readonly #destroy = inject(DestroyRef);
  readonly data = signal<PublishedConsent | null>(null);
  readonly terms = signal<PublishedConsent | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');
  load() {
    if (this.loading()) return;
    this.data.set(null);
    this.terms.set(null);
    this.error.set('');
    this.loading.set(true);
    forkJoin({
      consent: this.#api.current(LEGAL_DOCUMENT_KEYS.personalDataProcessing),
      terms: this.#api.current(LEGAL_DOCUMENT_KEYS.termsOfUse),
    })
      .pipe(takeUntilDestroyed(this.#destroy))
      .subscribe({
        next: ({ consent, terms }) => {
          this.data.set(consent);
          this.terms.set(terms);
          this.loading.set(false);
          if (!consent || !terms)
            this.error.set(
              'Регистрация станет доступна после публикации согласия на ПД и пользовательского соглашения.',
            );
        },
        error: (error: unknown) => {
          this.error.set(consentError(error));
          this.loading.set(false);
        },
      });
  }
}
