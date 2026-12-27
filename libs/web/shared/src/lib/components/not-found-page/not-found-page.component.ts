import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18nService } from '../../i18n/services/i18n.service';
import { TranslatePipe } from '../../i18n/pipes/translate.pipe';

/** Показывает локализованную страницу 404 и ссылку на главную. */
@Component({
  selector: 'wm-not-found-page',
  imports: [RouterLink, TranslatePipe],
  host: { '[attr.lang]': 'language()' },
  templateUrl: './not-found-page.component.html',
  styleUrl: './not-found-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotFoundPageComponent {
  readonly language = inject(I18nService).language;
}
