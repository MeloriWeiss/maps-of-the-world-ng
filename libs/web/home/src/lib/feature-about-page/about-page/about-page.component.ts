import {
  DecorativeMotionDirective,
  TranslationsDirective,
  TranslatePipe,
  I18nService,
} from '@wm/web/shared';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

/** Страница с описанием проекта и его возможностей. */
@Component({
  hostDirectives: [DecorativeMotionDirective],
  host: { '[attr.lang]': 'uiLanguage()' },
  selector: 'wm-about-page',
  imports: [TranslationsDirective, TranslatePipe, RouterLink],
  templateUrl: './about-page.component.html',
  styleUrl: './about-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AboutPageComponent {
  readonly uiLanguage = inject(I18nService).language;
}
