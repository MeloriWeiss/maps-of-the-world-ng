import {
  ChangeDetectionStrategy,
  Component,
  inject,
  output,
} from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { NewsFeedStore } from '@wm/web/data-access/news';
import {
  provideComponentTranslations,
  TranslationsDirective,
  TranslatePipe,
} from '@wm/web/shared';
import { NEWS_TRANSLATIONS } from '../../i18n/news-translations';

/** Прямая ссылка на список новостей с числом непрочитанных публикаций. */
@Component({
  selector: 'wm-news-menu',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, TranslationsDirective, TranslatePipe],
  providers: [provideComponentTranslations(NEWS_TRANSLATIONS)],
  templateUrl: './news-menu.component.html',
  styleUrl: './news-menu.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewsMenuComponent {
  readonly feed = inject(NewsFeedStore);
  readonly navigated = output<void>();
}
