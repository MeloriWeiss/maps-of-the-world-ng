import {
  computed,
  DestroyRef,
  effect,
  inject,
  Injectable,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { LEGAL_DOCUMENT_KEYS } from '@wm/shared/legal';
import type { LegalDocumentSummary, PublishedConsent } from '@wm/shared/legal';
import { CurrentAccountStore } from '../../profile';
import { ConsentDocumentsApiService } from '../services/consent-documents-api.service';
import { consentError } from '../utils/consent-error';
import { documentPresentation } from '../consts/document-types';

/** Использует статус из users/me или login; не опрашивает сервер при переходах и по таймеру. */
@Injectable({ providedIn: 'root' })
export class ConsentNoticeStore {
  readonly #account = inject(CurrentAccountStore);
  readonly #api = inject(ConsentDocumentsApiService);
  readonly #destroy = inject(DestroyRef);
  readonly #identity = computed(() => this.#account.user()?.id);
  readonly dismissedIds = signal<readonly number[]>([]);
  readonly proposals = computed<LegalDocumentSummary[]>(() => {
    const user = this.#account.user();
    if (user?.pendingDocuments) return user.pendingDocuments;
    return user?.pendingConsent
      ? [
          {
            ...user.pendingConsent,
            documentKey: LEGAL_DOCUMENT_KEYS.personalDataProcessing,
          },
        ]
      : [];
  });
  readonly proposed = computed(
    () =>
      this.proposals().find(
        (document) => !this.dismissedIds().includes(document.id),
      ) ?? null,
  );
  readonly available = computed(() => !!this.proposed());
  readonly actionLabel = computed(
    () =>
      documentPresentation(
        this.proposed()?.documentKey ??
          LEGAL_DOCUMENT_KEYS.personalDataProcessing,
      ).action,
  );
  readonly document = signal<PublishedConsent | null>(null);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  #request = 0;

  constructor() {
    effect(() => {
      this.#identity();
      this.#request++;
      this.dismissedIds.set([]);
      this.document.set(null);
      this.loading.set(false);
      this.saving.set(false);
      this.error.set('');
    });
  }

  open() {
    const proposed = this.proposed();
    const userId = this.#account.user()?.id;
    if (!proposed || !userId || this.loading()) return;
    const request = ++this.#request;
    this.error.set('');
    this.loading.set(true);
    this.#api
      .version(proposed.id, proposed.documentKey)
      .pipe(takeUntilDestroyed(this.#destroy))
      .subscribe({
        next: (document) => {
          if (request !== this.#request || userId !== this.#account.user()?.id)
            return;
          this.document.set(document);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          if (request !== this.#request) return;
          this.loading.set(false);
          this.error.set(consentError(error));
        },
      });
  }

  postpone() {
    if (this.saving()) return;
    this.#request++;
    const id = this.proposed()?.id;
    if (id !== undefined) this.dismissedIds.update((ids) => [...ids, id]);
    this.document.set(null);
    this.loading.set(false);
  }

  decide(accepted: boolean) {
    const document = this.document();
    const userId = this.#account.user()?.id;
    const proposed = this.proposed();
    if (!document || !userId || !proposed || this.saving()) return;
    const request = ++this.#request;
    this.saving.set(true);
    this.error.set('');
    this.#api
      .decide(document.id, accepted, proposed.documentKey)
      .pipe(takeUntilDestroyed(this.#destroy))
      .subscribe({
        next: () => {
          if (request !== this.#request || userId !== this.#account.user()?.id)
            return;
          const user = this.#account.user();
          if (user)
            this.#account.authenticate({
              ...user,
              pendingDocuments: this.proposals().filter(
                (proposal) => proposal.id !== document.id,
              ),
              pendingConsent:
                user.pendingConsent?.id === document.id
                  ? null
                  : user.pendingConsent,
            });
          this.document.set(null);
          this.saving.set(false);
        },
        error: (error: unknown) => {
          if (request !== this.#request) return;
          this.error.set(consentError(error));
          this.saving.set(false);
        },
      });
  }
}
