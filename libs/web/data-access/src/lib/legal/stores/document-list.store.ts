import { documentListItems, sortDocumentList } from '../utils/document-list';
import {
  computed,
  DestroyRef,
  inject,
  Injectable,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { forkJoin, map } from 'rxjs';
import { UserRole } from '@wm/shared/users';
import { CurrentAccountStore } from '../../profile';
import { ConsentDocumentsApiService } from '../services/consent-documents-api.service';
import { LEGAL_DOCUMENT_TYPES } from '../consts/document-types';
import { DOCUMENT_LIST_PAGE_SIZE } from '../consts/document-list';
import type { DocumentListItem } from '../interfaces/document-list-item';
import { consentError } from '../utils/consent-error';

/** Загружает общий архив двух типов; фильтрует и разбивает его на страницы без повторных HTTP-запросов. */
@Injectable()
export class DocumentListStore {
  readonly #api = inject(ConsentDocumentsApiService);
  readonly #account = inject(CurrentAccountStore);
  readonly #destroy = inject(DestroyRef);
  readonly canEdit = computed(
    () => this.#account.user()?.role === UserRole.superAdmin,
  );
  readonly types = LEGAL_DOCUMENT_TYPES;
  readonly items = signal<DocumentListItem[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly search = signal('');
  readonly type = signal('all');
  readonly status = signal('all');
  readonly requestedPage = signal(1);
  readonly filtered = computed(() => {
    const search = this.search().trim().toLocaleLowerCase('ru');
    const type = this.type();
    const status = this.status();
    return this.items().filter(
      (item) =>
        (type === 'all' || item.documentKey === type) &&
        (status === 'all' ||
          (status === 'current' ? item.current : !item.current)) &&
        (!search ||
          `${item.title} ${item.version}`
            .toLocaleLowerCase('ru')
            .includes(search)),
    );
  });
  readonly total = computed(() => this.filtered().length);
  readonly maxPage = computed(() =>
    Math.max(1, Math.ceil(this.total() / DOCUMENT_LIST_PAGE_SIZE)),
  );
  readonly page = computed(() =>
    Math.min(this.requestedPage(), this.maxPage()),
  );
  readonly visible = computed(() => {
    const offset = (this.page() - 1) * DOCUMENT_LIST_PAGE_SIZE;
    return this.filtered().slice(offset, offset + DOCUMENT_LIST_PAGE_SIZE);
  });

  /** Параметры URL задают применённые фильтры, включая восстановление при возврате назад. */
  filter(search: string, type: string, status: string, page: string | null) {
    this.search.set(search);
    this.type.set(this.types.some((item) => item.key === type) ? type : 'all');
    this.status.set(
      status === 'current' || status === 'archived' ? status : 'all',
    );
    const parsed = Number(page);
    this.requestedPage.set(
      Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 1,
    );
  }

  load() {
    if (this.loading()) return;
    this.loading.set(true);
    this.error.set('');
    forkJoin(
      this.types.map((type) =>
        forkJoin({
          current: this.#api.current(type.key),
          history: this.#api.versions(type.key),
        }).pipe(
          map(({ current, history }) =>
            documentListItems(history, current, type.key, type.label),
          ),
        ),
      ),
    )
      .pipe(takeUntilDestroyed(this.#destroy))
      .subscribe({
        next: (groups) => {
          this.items.set(sortDocumentList(groups));
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.error.set(consentError(error));
          this.loading.set(false);
        },
      });
  }
}
