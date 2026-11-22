import { inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, EMPTY, Subject, switchMap, tap } from 'rxjs';
import type { NewsPreview } from '@wm/shared/news';
import { NewsApiService } from '../services/news-api.service';
import { emptyNewsPage } from '../consts/news-state';
import { newsError } from '../utils/news-error';

/** Пагинация постоянной публичной ленты; устаревшие запросы отменяются. */
@Injectable()
export class NewsListStore {
  readonly #api = inject(NewsApiService);
  readonly #requests = new Subject<number>();
  readonly data = signal(emptyNewsPage<NewsPreview>());
  readonly loading = signal(false);
  readonly error = signal('');

  constructor() {
    this.#requests
      .pipe(
        switchMap((page) => {
          this.loading.set(true);
          this.error.set('');
          return this.#api.list(page).pipe(
            tap((data) => {
              this.data.set(data);
              this.loading.set(false);
            }),
            catchError((error: unknown) => {
              this.error.set(newsError(error));
              this.loading.set(false);
              return EMPTY;
            }),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe();
  }

  load(page: number) {
    this.#requests.next(page);
  }
}
