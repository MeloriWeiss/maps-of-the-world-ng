import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  AdminNews,
  NewsArticle,
  NewsDraft,
  NewsFilters,
  NewsPage,
  NewsPreview,
} from '@wm/shared/news';
import { API_CONFIG, BYPASS_GLOBAL_ERROR } from '../../shared';
import { defer, map, of, shareReplay, switchMap, tap } from 'rxjs';
import type { Observable } from 'rxjs';

/** HTTP-доступ к новостям; ошибки отображаются локально в соответствующем сценарии. */
@Injectable({ providedIn: 'root' })
export class NewsApiService {
  readonly #http = inject(HttpClient);
  readonly #base = `${inject(API_CONFIG).baseUrl}news`;
  readonly #admin = `${inject(API_CONFIG).baseUrl}admin/news`;
  #initialized = false;
  /** Первый общий запрос выдаёт cookie до параллельной загрузки анонсов и статьи. */
  readonly #initialList = defer(() => this.#requestList(1)).pipe(
    tap(() => {
      this.#initialized = true;
    }),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  list(page = 1): Observable<NewsPage<NewsPreview>> {
    return defer(() => {
      if (!this.#initialized && page === 1) return this.#initialList;
      return this.#visitorReady().pipe(
        switchMap(() => this.#requestList(page)),
      );
    });
  }

  #requestList(page: number) {
    return this.#http.get<NewsPage<NewsPreview>>(
      this.#base,
      this.#options({ page }),
    );
  }
  article(slug: string) {
    return defer(() => this.#visitorReady()).pipe(
      switchMap(() =>
        this.#http.get<NewsArticle>(
          `${this.#base}/${encodeURIComponent(slug)}`,
          this.#options(),
        ),
      ),
    );
  }

  /** Сообщает об успешной подготовке cookie, не передавая страницу в поток готовности. */
  #visitorReady(): Observable<boolean> {
    return this.#initialized
      ? of(true)
      : this.#initialList.pipe(map(() => true));
  }
  view(id: string) {
    return this.#http.post<{ read: boolean }>(
      `${this.#base}/${id}/views`,
      {},
      this.#options(),
    );
  }
  adminList(filters: NewsFilters) {
    return this.#http.get<NewsPage<AdminNews>>(
      this.#admin,
      this.#options(filters),
    );
  }
  details(id: string) {
    return this.#http.get<AdminNews>(`${this.#admin}/${id}`, this.#options());
  }
  save(draft: NewsDraft, id?: string) {
    return id
      ? this.#http.patch<AdminNews>(
          `${this.#admin}/${id}`,
          draft,
          this.#options(),
        )
      : this.#http.post<AdminNews>(this.#admin, draft, this.#options());
  }
  availability(id: string, active: boolean) {
    return this.#http.patch<AdminNews>(
      `${this.#admin}/${id}/availability`,
      { active },
      this.#options(),
    );
  }

  #options(filters: NewsFilters = {}) {
    let params = new HttpParams();
    for (const [key, value] of Object.entries(filters)) {
      if (value !== undefined && value !== '')
        params = params.set(key, String(value));
    }
    return {
      params,
      withCredentials: true,
      context: new HttpContext().set(BYPASS_GLOBAL_ERROR, true),
    };
  }
}
