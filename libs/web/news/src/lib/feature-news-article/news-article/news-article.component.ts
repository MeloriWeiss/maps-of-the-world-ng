import { DatePipe } from '@angular/common';
import {
  afterRender,
  ChangeDetectionStrategy,
  Component,
  inject,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { EmptyStateComponent } from '@wm/web/common-ui';
import { NewsArticleStore } from '@wm/web/data-access/news';
import {
  I18nService,
  TranslationService,
  TranslationsDirective,
  TranslatePipe,
} from '@wm/web/shared';
import { NewsArticlePageFacade } from '../../facades/news-article-page.facade';

/** Полный текст. Открытие учитывается после рендера, независимо от наличия анонса в шапке. */
@Component({
  selector: 'wm-news-article',
  standalone: true,
  imports: [
    DatePipe,
    EmptyStateComponent,
    RouterLink,
    TranslationsDirective,
    TranslatePipe,
  ],
  providers: [NewsArticleStore, NewsArticlePageFacade],
  templateUrl: './news-article.component.html',
  styleUrl: './news-article.component.scss',
  host: { '[attr.lang]': 'language()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewsArticleComponent {
  readonly language = inject(I18nService).language;
  readonly page = inject(NewsArticlePageFacade);
  readonly store = this.page.store;
  readonly #translations = inject(TranslationService);

  constructor() {
    afterRender(() => {
      if (this.#translations.ready()) this.store.markVisible();
    });
  }
}
