import { effect, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { distinctUntilChanged, map } from 'rxjs';
import { NEWS_LIMITS } from '@wm/shared/news';
import { NewsListStore } from '@wm/web/data-access/news';
import { PaginationService } from '@wm/web/common-ui';
import { SeoService, TranslationService } from '@wm/web/shared';

/** Связывает пагинацию URL с лентой и политикой индексации страниц списка. */
@Injectable()
export class NewsListPageFacade {
  readonly store = inject(NewsListStore);
  readonly #seo = inject(SeoService);
  readonly #translations = inject(TranslationService);
  readonly #route = inject(ActivatedRoute);
  readonly #page = signal(1);
  readonly #hasQuery = signal(false);
  readonly #pagination = inject(PaginationService);

  constructor() {
    effect(() => {
      const data = this.store.data();
      this.#pagination.currentPage.set(data.page);
      this.#pagination.maxPage.set(
        Math.max(1, Math.ceil(data.total / data.pageSize)),
      );
    });
    this.#route.queryParamMap
      .pipe(
        map((params) => {
          this.#hasQuery.set(params.keys.length > 0);
          const page = Number(params.get('page') ?? 1);
          return Number.isSafeInteger(page) &&
            page > 0 &&
            page <= NEWS_LIMITS.maxPage
            ? page
            : 1;
        }),
        distinctUntilChanged(),
        takeUntilDestroyed(),
      )
      .subscribe((page) => {
        this.#page.set(page);
        this.store.load(page);
      });

    effect(() => {
      if (!this.#translations.ready()) return;
      const page = this.#page();
      this.#seo.update(
        {
          title:
            page === 1
              ? this.#translations.translate('news.latest')
              : `${this.#translations.translate('news.latest')} — ${this.#translations.translate('news.page', { page })}`,
          description: this.#translations.translate('news.intro'),
          index: !this.#hasQuery() && !this.store.error(),
          canonicalPath: page === 1 ? '/news' : `/news?page=${page}`,
        },
        '/news',
      );
    });
  }
}
