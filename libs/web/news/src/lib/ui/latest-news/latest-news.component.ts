import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NewsFeedStore } from '@wm/web/data-access/news';
import {
  provideComponentTranslations,
  TranslationsDirective,
  TranslatePipe,
} from '@wm/web/shared';
import { NEWS_TRANSLATIONS } from '../../i18n/news-translations';
import { NewsCardComponent } from '../news-card/news-card.component';

/** Последние публикации под первым экраном главной; прочитанные анонсы сохраняются. */
@Component({
  selector: 'wm-latest-news',
  standalone: true,
  imports: [
    RouterLink,
    TranslationsDirective,
    TranslatePipe,
    NewsCardComponent,
  ],
  providers: [provideComponentTranslations(NEWS_TRANSLATIONS)],
  templateUrl: './latest-news.component.html',
  styleUrl: './latest-news.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LatestNewsComponent {
  readonly feed = inject(NewsFeedStore);
}
