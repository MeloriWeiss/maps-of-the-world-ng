import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ErrorComponent } from '@wm/web/common-ui';
import { I18nService } from '../../i18n/services/i18n.service';
import { TranslatePipe } from '../../i18n/pipes/translate.pipe';

/** Локализует страницу 404, сохраняя независимость общего UI от web/shared. */
@Component({
  selector: 'wm-not-found-page',
  imports: [ErrorComponent, TranslatePipe],
  host: { '[attr.lang]': 'language()' },
  templateUrl: './not-found-page.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotFoundPageComponent {
  readonly language = inject(I18nService).language;
}
