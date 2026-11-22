import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { NewsPreview } from '@wm/shared/news';
import { TranslatePipe } from '@wm/web/shared';

/** Семантический анонс с постоянной ссылкой и независимой отметкой прочтения. */
@Component({
  selector: 'wm-news-card',
  standalone: true,
  imports: [DatePipe, RouterLink, TranslatePipe],
  templateUrl: './news-card.component.html',
  styleUrl: './news-card.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewsCardComponent {
  readonly article = input.required<NewsPreview>();
  readonly headingLevel = input<2 | 3>(2);
}
