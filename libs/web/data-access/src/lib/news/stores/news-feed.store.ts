import { computed, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import {
  catchError,
  debounceTime,
  distinctUntilChanged,
  EMPTY,
  filter,
  merge,
  Subject,
  switchMap,
  tap,
} from 'rxjs';
import { NEWS_LIMITS } from '@wm/shared/news';
import type { NewsArticle, NewsPreview } from '@wm/shared/news';
import { AuthService } from '../../auth';
import { NewsApiService } from '../services/news-api.service';
import { emptyNewsPage } from '../consts/news-state';

/** Общие анонсы и непрочитанные: обновляются при навигации и смене авторизации, без polling. */
@Injectable({ providedIn: 'root' })
export class NewsFeedStore {
  readonly #api = inject(NewsApiService);
  readonly #refresh = new Subject<void>();
  readonly #data = signal(emptyNewsPage<NewsPreview>());
  readonly unreadCount = computed(() => this.#data().unreadCount);
  readonly latest = computed(() =>
    this.#data().items.slice(0, NEWS_LIMITS.previewCount),
  );
  readonly menuItems = computed(() =>
    this.#data().items.slice(0, NEWS_LIMITS.menuCount),
  );
  readonly loading = signal(false);
  readonly failed = signal(false);

  constructor() {
    const auth = inject(AuthService).isAuthorized$.pipe(
      distinctUntilChanged(),
      tap(() => this.#data.set(emptyNewsPage())),
    );
    const navigation = inject(Router).events.pipe(
      filter((event) => event instanceof NavigationEnd),
    );
    merge(auth, navigation, this.#refresh)
      .pipe(
        debounceTime(0),
        switchMap(() => {
          this.loading.set(true);
          this.failed.set(false);
          return this.#api.list().pipe(
            tap((data) => {
              this.#data.set(data);
              this.loading.set(false);
            }),
            catchError(() => {
              this.loading.set(false);
              this.failed.set(true);
              return EMPTY;
            }),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe();
  }

  refresh() {
    this.#refresh.next();
  }

  /** Меняет только признак прочтения; карточка сохраняется на своём месте. */
  markRead(article: NewsArticle) {
    if (article.read) return;
    this.#data.update((page) => ({
      ...page,
      unreadCount: Math.max(0, page.unreadCount - 1),
      items: page.items.map((item) =>
        item.id === article.id ? { ...item, read: true } : item,
      ),
    }));
    this.refresh();
  }
}
