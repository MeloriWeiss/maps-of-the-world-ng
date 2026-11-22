import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import {
  EmptyStateComponent,
  PaginationComponent,
  PaginationService,
} from '@wm/web/common-ui';
import { NewsListStore } from '@wm/web/data-access/news';
import {
  I18nService,
  TranslationsDirective,
  TranslatePipe,
} from '@wm/web/shared';
import { NewsListPageFacade } from '../../facades/news-list-page.facade';
import { NewsCardComponent } from '../../ui/news-card/news-card.component';

/** Публичный архив, сохраняющий доступ к уже прочитанным новостям. */
@Component({
  selector: 'wm-news-list',
  standalone: true,
  imports: [
    EmptyStateComponent,
    PaginationComponent,
    TranslationsDirective,
    TranslatePipe,
    NewsCardComponent,
  ],
  providers: [NewsListStore, NewsListPageFacade, PaginationService],
  templateUrl: './news-list.component.html',
  styleUrl: './news-list.component.scss',
  host: { '[attr.lang]': 'language()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewsListComponent {
  readonly language = inject(I18nService).language;
  readonly store = inject(NewsListPageFacade).store;
}
