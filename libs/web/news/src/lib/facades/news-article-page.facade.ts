import { effect, inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { combineLatest, distinctUntilChanged, map } from 'rxjs';
import { AuthService } from '@wm/web/data-access/auth';
import { NewsArticleStore } from '@wm/web/data-access/news';
import { SEO_CONFIG, SeoService, TranslationService } from '@wm/web/shared';

/** Объединяет параметры маршрута и SEO статьи; HTTP-сценарий остаётся в data-access. */
@Injectable()
export class NewsArticlePageFacade {
  readonly store = inject(NewsArticleStore);
  readonly #seo = inject(SeoService);
  readonly #config = inject(SEO_CONFIG);
  readonly #translations = inject(TranslationService);
  readonly #route = inject(ActivatedRoute);

  constructor() {
    combineLatest([
      this.#route.paramMap.pipe(
        map((params) => params.get('slug') ?? ''),
        distinctUntilChanged(),
      ),
      inject(AuthService).isAuthorized$.pipe(distinctUntilChanged()),
    ])
      .pipe(takeUntilDestroyed())
      .subscribe(([slug]) => this.store.load(slug));

    effect(() => {
      if (!this.#translations.ready()) return;
      const article = this.store.article();
      if (!article) {
        this.#seo.update(
          {
            title: this.#translations.translate('news.title'),
            description: this.#translations.translate('news.intro'),
            index: false,
          },
          `/news/${this.#route.snapshot.paramMap.get('slug') ?? ''}`,
        );
        return;
      }
      const path = `/news/${article.slug}`;
      this.#seo.update(
        {
          title: article.title,
          description: article.summary,
          canonicalPath: path,
          index: true,
          type: 'article',
          structuredData: {
            '@context': 'https://schema.org',
            '@type': 'NewsArticle',
            headline: article.title,
            description: article.summary,
            datePublished: article.publishedAt,
            mainEntityOfPage: new URL(path, this.#config.siteUrl).toString(),
          },
        },
        path,
      );
    });
  }

  retry() {
    this.store.load(this.#route.snapshot.paramMap.get('slug') ?? '');
  }
}
