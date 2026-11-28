import type { DocumentPageContext } from '../interfaces/document-page-context';
import {
  computed,
  DestroyRef,
  inject,
  Injectable,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { forkJoin } from 'rxjs';
import type {
  LegalDocumentKey,
  PublishedConsent,
  PublishConsent,
} from '@wm/shared/legal';
import { LEGAL_DOCUMENT_KEYS, CONSENT_LIMITS } from '@wm/shared/legal';
import { UserRole } from '@wm/shared/users';
import { CurrentAccountStore } from '../../profile';
import { ConsentDocumentsApiService } from '../services/consent-documents-api.service';
import { consentError } from '../utils/consent-error';
import {
  documentPresentation,
  LEGAL_DOCUMENT_TYPES,
} from '../consts/document-types';
import { suggestDocumentVersion } from '../utils/document-version';

/** Редактор новой редакции: ADMIN читает, SUPER_ADMIN публикует; архив не редактируется. */
@Injectable()
export class ConsentAdminStore {
  readonly #api = inject(ConsentDocumentsApiService);
  readonly #account = inject(CurrentAccountStore);
  readonly #destroy = inject(DestroyRef);
  readonly canEdit = computed(
    () => this.#account.user()?.role === UserRole.superAdmin,
  );
  readonly limits = CONSENT_LIMITS;
  readonly types = LEGAL_DOCUMENT_TYPES;
  readonly documentKey = signal<LegalDocumentKey>(
    LEGAL_DOCUMENT_KEYS.personalDataProcessing,
  );
  readonly presentation = computed(() =>
    documentPresentation(this.documentKey()),
  );
  readonly editorOpen = signal(false);
  readonly preview = signal(false);
  readonly dirty = signal(false);
  readonly canRestore = computed(
    () =>
      this.canEdit() &&
      !!this.selected() &&
      !!this.current() &&
      this.selected()?.id !== this.current()?.id,
  );
  #request = 0;
  #pageContext: DocumentPageContext | null = null;
  readonly pageMissing = signal(false);
  readonly current = signal<PublishedConsent | null>(null);
  readonly history = signal<PublishedConsent[]>([]);
  readonly selected = signal<PublishedConsent | null>(null);
  readonly draft = signal<PublishConsent>({
    baseVersionId: 0,
    title: '',
    version: '',
    body: '',
  });
  readonly loading = signal(false);
  readonly ready = signal(false);
  readonly publishing = signal(false);
  readonly error = signal('');
  readonly success = signal('');
  readonly valid = computed(() => {
    const draft = this.draft();
    return (
      this.ready() &&
      draft.baseVersionId >= 0 &&
      CONSENT_LIMITS.versionPattern.test(draft.version) &&
      draft.title.trim().length > 0 &&
      draft.title.length <= CONSENT_LIMITS.titleLength &&
      draft.body.trim().length > 0 &&
      draft.body.length <= CONSENT_LIMITS.bodyLength
    );
  });

  load() {
    if (this.loading() || this.publishing()) return;
    const request = ++this.#request;
    const key = this.documentKey();
    this.loading.set(true);
    this.error.set('');
    forkJoin({
      current: this.#api.current(key),
      history: this.#api.versions(key),
    })
      .pipe(takeUntilDestroyed(this.#destroy))
      .subscribe({
        next: ({ current, history }) => {
          if (request !== this.#request) return;
          this.current.set(current);
          this.history.set(history);
          this.selected.set(current);
          this.editorOpen.set(false);
          this.dirty.set(false);
          if (this.#pageContext) {
            this.#initializePage(this.#pageContext);
          } else if (!current && this.canEdit()) {
            this.begin();
          }
          this.ready.set(true);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          if (request !== this.#request) return;
          this.error.set(consentError(error));
          this.loading.set(false);
        },
      });
  }

  /** Открывает отдельную страницу, не смешивая выбор архивной записи с состоянием черновика. */
  openPage(context: DocumentPageContext) {
    if (this.publishing()) return;
    this.#request++;
    this.#pageContext = context;
    this.loading.set(false);
    this.ready.set(false);
    this.pageMissing.set(false);
    this.documentKey.set(context.key);
    this.current.set(null);
    this.selected.set(null);
    this.history.set([]);
    this.editorOpen.set(false);
    this.dirty.set(false);
    this.success.set('');
    this.load();
  }

  #initializePage(context: DocumentPageContext) {
    if (context.versionId !== null) {
      const selected = this.history().find(
        (item) => String(item.id) === context.versionId,
      );
      this.selected.set(selected ?? null);
      this.pageMissing.set(!selected);
      return;
    }
    const source = context.sourceId
      ? this.history().find((item) => String(item.id) === context.sourceId)
      : this.current();
    if (context.sourceId && !source) {
      this.pageMissing.set(true);
      return;
    }
    this.begin(source ?? null);
  }

  /** Смена раздела допускается после подтверждения потери несохранённого ввода на уровне UI. */
  selectType(key: LegalDocumentKey) {
    if (this.publishing() || key === this.documentKey()) return;
    this.#request++;
    this.loading.set(false);
    this.ready.set(false);
    this.documentKey.set(key);
    this.current.set(null);
    this.selected.set(null);
    this.editorOpen.set(false);
    this.dirty.set(false);
    this.success.set('');
    this.load();
  }

  /** Создаёт отдельный черновик, не изменяя текущую или выбранную архивную запись. */
  begin(source: PublishedConsent | null = this.current()) {
    if (!this.canEdit() || this.publishing()) return;
    this.draft.set({
      baseVersionId: this.current()?.id ?? 0,
      version: suggestDocumentVersion(this.history()),
      title: source?.title ?? this.presentation().title,
      body: source?.body ?? '',
    });
    this.editorOpen.set(true);
    this.preview.set(false);
    this.dirty.set(false);
  }

  cancel() {
    this.editorOpen.set(false);
    this.dirty.set(false);
  }

  /** Переключает публикацию на выбранную архивную редакцию без удаления подтверждений. */
  restore() {
    const selected = this.selected();
    const current = this.current();
    if (!selected || !current || !this.canRestore() || this.publishing())
      return;
    this.publishing.set(true);
    this.error.set('');
    this.#api
      .restore(
        { baseVersionId: current.id, documentVersionId: selected.id },
        this.documentKey(),
      )
      .pipe(takeUntilDestroyed(this.#destroy))
      .subscribe({
        next: (restored) => {
          this.current.set(restored);
          this.selected.set(restored);
          this.editorOpen.set(false);
          this.dirty.set(false);
          this.success.set(
            'Архивная редакция сделана текущей. История и подтверждения пользователей сохранены.',
          );
          this.publishing.set(false);
        },
        error: (error: unknown) => {
          this.error.set(consentError(error));
          this.publishing.set(false);
        },
      });
  }

  patch(patch: Partial<PublishConsent>) {
    if (!this.canEdit() || this.publishing()) return;
    this.draft.update((draft) => ({ ...draft, ...patch }));
    this.dirty.set(true);
    this.success.set('');
  }

  publish() {
    if (!this.canEdit() || !this.valid() || this.publishing()) return;
    this.publishing.set(true);
    this.error.set('');
    this.#api
      .publish(this.draft(), this.documentKey())
      .pipe(takeUntilDestroyed(this.#destroy))
      .subscribe({
        next: (published) => {
          this.current.set(published);
          this.history.update((history) => [published, ...history]);
          this.selected.set(published);
          this.editorOpen.set(false);
          this.dirty.set(false);
          this.success.set(
            'Редакция опубликована. Пользователи увидят предложение при следующем входе.',
          );
          this.publishing.set(false);
        },
        error: (error: unknown) => {
          this.error.set(consentError(error));
          this.publishing.set(false);
        },
      });
  }
}
