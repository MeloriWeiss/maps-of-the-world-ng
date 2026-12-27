import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  InputComponent,
  SelectComponent,
  SelectOptionComponent,
  PaginationComponent,
  PaginationService,
  EmptyStateComponent,
} from '@wm/web/common-ui';
import { DocumentListStore } from '@wm/web/data-access/legal';

/** Общий список редакций с фильтрами в URL; создание и просмотр открываются отдельно. */
@Component({
  selector: 'wm-admin-legal-documents',
  standalone: true,
  imports: [
    EmptyStateComponent,
    DatePipe,
    FormsModule,
    RouterLink,
    InputComponent,
    SelectComponent,
    SelectOptionComponent,
    PaginationComponent,
  ],
  providers: [DocumentListStore, PaginationService],
  templateUrl: './legal-documents.component.html',
  styleUrl: './legal-documents.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LegalDocumentsComponent {
  readonly store = inject(DocumentListStore);
  readonly #route = inject(ActivatedRoute);
  readonly #router = inject(Router);
  readonly #pagination = inject(PaginationService);
  search = '';
  type = 'all';
  status = 'all';

  constructor() {
    this.#route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      this.store.filter(
        params.get('search') ?? '',
        params.get('type') ?? 'all',
        params.get('status') ?? 'all',
        params.get('page'),
      );
      this.search = this.store.search();
      this.type = this.store.type();
      this.status = this.store.status();
    });
    effect(() => {
      this.#pagination.currentPage.set(this.store.page());
      this.#pagination.maxPage.set(this.store.maxPage());
    });
    this.store.load();
  }

  /** Фильтры сбрасывают страницу; запросы архива повторно не выполняются. */
  applyFilters() {
    void this.#router.navigate([], {
      relativeTo: this.#route,
      queryParams: {
        search: this.search || null,
        type: this.type === 'all' ? null : this.type,
        status: this.status === 'all' ? null : this.status,
        page: 1,
      },
    });
  }
}
