import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, EMPTY, Subject, switchMap, tap } from 'rxjs';
import type { NewsArticle } from '@wm/shared/news';
import { NewsApiService } from '../services/news-api.service';
import { NewsFeedStore } from './news-feed.store';
import { newsError } from '../utils/news-error';

/** Загружает статью и отдельно фиксирует её фактическое открытие в представлении. */
@Injectable()
export class NewsArticleStore {
  readonly #api = inject(NewsApiService);
  readonly #feed = inject(NewsFeedStore);
  readonly #destroy = inject(DestroyRef);
  readonly #requests = new Subject<string>();
  readonly article = signal<NewsArticle | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly viewFailed = signal(false);
  #marking = false;
  #version = 0;

  constructor() {
    this.#requests
      .pipe(
        switchMap((slug) => {
          this.#version++;
          this.#marking = false;
          this.article.set(null);
          this.loading.set(true);
          this.error.set('');
          this.viewFailed.set(false);
          return this.#api.article(slug).pipe(
            tap((article) => {
              this.article.set(article);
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

  load(slug: string) {
    this.#requests.next(slug);
  }

  /** Вызывается после отображения текста. Ошибка учёта не скрывает саму новость. */
  markVisible() {
    const article = this.article();
    if (!article || article.read || this.#marking || this.viewFailed()) return;
    this.#marking = true;
    const version = this.#version;

    this.#api
      .view(article.id)
      .pipe(takeUntilDestroyed(this.#destroy))
      .subscribe({
        next: () => {
          if (version !== this.#version) return;
          this.#feed.markRead(article);
          this.article.set({ ...article, read: true });
          this.#marking = false;
        },
        error: () => {
          if (version === this.#version) {
            this.#marking = false;
            this.viewFailed.set(true);
          }
        },
      });
  }
}
