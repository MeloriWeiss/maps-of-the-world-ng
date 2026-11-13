import {
  TranslationsDirective,
  TranslatePipe,
  I18nService,
} from '@wm/web/shared';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

/** Объединяет страницы административного раздела и его навигацию. */
@Component({
  host: { '[attr.lang]': 'uiLanguage()' },
  selector: 'wm-admin-page',
  imports: [
    TranslationsDirective,
    TranslatePipe,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
  ],
  templateUrl: './admin-page.component.html',
  styleUrl: './admin-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminPageComponent {
  readonly uiLanguage = inject(I18nService).language;
}
