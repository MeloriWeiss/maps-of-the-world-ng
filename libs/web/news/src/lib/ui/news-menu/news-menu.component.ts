import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  inject,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { EmptyStateComponent, PopoverComponent } from '@wm/web/common-ui';
import { NewsFeedStore } from '@wm/web/data-access/news';
import {
  provideComponentTranslations,
  TranslationsDirective,
  TranslatePipe,
} from '@wm/web/shared';
import { NEWS_TRANSLATIONS } from '../../i18n/news-translations';

/** Постоянный вход в новости с числом непрочитанных и последними анонсами. */
@Component({
  selector: 'wm-news-menu',
  standalone: true,
  imports: [
    DatePipe,
    RouterLink,
    PopoverComponent,
    EmptyStateComponent,
    TranslationsDirective,
    TranslatePipe,
  ],
  providers: [provideComponentTranslations(NEWS_TRANSLATIONS)],
  templateUrl: './news-menu.component.html',
  styleUrl: './news-menu.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewsMenuComponent {
  readonly feed = inject(NewsFeedStore);
  readonly navigated = output<void>();
}
