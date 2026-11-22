import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { NewsFilters } from '@wm/shared/news';
import { NEWS_LIMITS } from '@wm/shared/news';
import {
  InputComponent,
  SelectComponent,
  SelectOptionComponent,
  EmptyStateComponent,
  PaginationComponent,
  PaginationService,
} from '@wm/web/common-ui';
import { AdminNewsStore } from '@wm/web/data-access/news';
import { TranslationsDirective, TranslatePipe } from '@wm/web/shared';

/** Управление публикациями с отдельными счётчиками аккаунтов и гостевых браузеров. */
@Component({
  selector: 'wm-admin-news',
  standalone: true,
  imports: [
    DatePipe,
    FormsModule,
    RouterLink,
    InputComponent,
    EmptyStateComponent,
    PaginationComponent,
    SelectComponent,
    SelectOptionComponent,
    TranslationsDirective,
    TranslatePipe,
  ],
  providers: [AdminNewsStore, PaginationService],
  templateUrl: './news.component.html',
  styleUrl: './news.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminNewsComponent {
  readonly store = inject(AdminNewsStore);
  readonly limits = NEWS_LIMITS;
  readonly #pagination = inject(PaginationService);
  readonly #route = inject(ActivatedRoute);
  readonly #router = inject(Router);
  search = '';
  status: NewsFilters['status'] = 'all';

  constructor() {
    this.#route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const requested = Number(params.get('page') ?? 1);
      const page =
        Number.isSafeInteger(requested) &&
        requested > 0 &&
        requested <= NEWS_LIMITS.maxPage
          ? requested
          : 1;
      this.search = params.get('search') ?? '';
      this.status = 'all';
      this.selectStatus(params.get('status') ?? 'all');
      this.store.load({ page, search: this.search, status: this.status });
    });
    effect(() => {
      const data = this.store.data();
      this.#pagination.currentPage.set(data.page);
      this.#pagination.maxPage.set(
        Math.max(1, Math.ceil(data.total / data.pageSize)),
      );
    });
  }

  applyFilters() {
    void this.#router.navigate([], {
      relativeTo: this.#route,
      queryParams: {
        page: null,
        search: this.search.trim() || null,
        status: this.status === 'all' ? null : this.status,
      },
      queryParamsHandling: 'merge',
    });
  }

  selectStatus(value: string) {
    if (
      value === 'all' ||
      value === 'draft' ||
      value === 'active' ||
      value === 'inactive'
    )
      this.status = value;
  }
}
