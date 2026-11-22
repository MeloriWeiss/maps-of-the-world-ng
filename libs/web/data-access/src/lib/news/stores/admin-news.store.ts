import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, EMPTY, Subject, switchMap, tap } from 'rxjs';
import type { Observable } from 'rxjs';
import type { AdminNews, NewsDraft, NewsFilters } from '@wm/shared/news';
import { NewsApiService } from '../services/news-api.service';
import { NewsFeedStore } from './news-feed.store';
import { emptyNewsPage } from '../consts/news-state';
import { newsError } from '../utils/news-error';

/** Список, редактор и команды публикации. Не удаляет новости и историю просмотров. */
@Injectable()
export class AdminNewsStore {
  readonly #api = inject(NewsApiService);
  readonly #feed = inject(NewsFeedStore);
  readonly #destroy = inject(DestroyRef);
  readonly #lists = new Subject<NewsFilters>();
  readonly #details = new Subject<string>();
  readonly data = signal(emptyNewsPage<AdminNews>());
  readonly item = signal<AdminNews | null>(null);
  readonly filters = signal<NewsFilters>({
    page: 1,
    status: 'all',
    search: '',
  });
  readonly loading = signal(false);
  readonly pending = signal(false);
  readonly error = signal('');
  readonly saved = signal(false);

  constructor() {
    this.#lists
      .pipe(
        switchMap((filters) =>
          this.#load(this.#api.adminList(filters), (data) =>
            this.data.set(data),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe();
    this.#details
      .pipe(
        switchMap((id) => {
          this.item.set(null);
          return this.#load(this.#api.details(id), (item) =>
            this.item.set(item),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe();
  }

  load(patch: NewsFilters = {}) {
    this.filters.update((filters) => ({ ...filters, ...patch }));
    this.#lists.next(this.filters());
  }
  details(id: string) {
    this.#details.next(id);
  }
  save(draft: NewsDraft) {
    this.#command(this.#api.save(draft, this.item()?.id));
  }
  availability() {
    const item = this.item();
    if (item) this.#command(this.#api.availability(item.id, !item.active));
  }

  #load<T>(request: Observable<T>, receive: (value: T) => void) {
    this.loading.set(true);
    this.error.set('');
    this.saved.set(false);
    return request.pipe(
      tap((value) => {
        receive(value);
        this.loading.set(false);
      }),
      catchError((error: unknown) => {
        this.error.set(newsError(error));
        this.loading.set(false);
        return EMPTY;
      }),
    );
  }

  #command(request: Observable<AdminNews>) {
    if (this.pending() || this.loading()) return;
    this.pending.set(true);
    this.error.set('');
    this.saved.set(false);
    request.pipe(takeUntilDestroyed(this.#destroy)).subscribe({
      next: (item) => {
        this.item.set(item);
        this.pending.set(false);
        this.saved.set(true);
        this.#feed.refresh();
      },
      error: (error: unknown) => {
        this.pending.set(false);
        this.error.set(newsError(error));
      },
    });
  }
}
