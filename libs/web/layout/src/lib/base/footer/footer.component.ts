import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SvgComponent } from '@wm/web/common-ui';
import { I18nService, TranslatePipe } from '@wm/web/shared';
import { PrivacyNoticeService } from '@wm/web/shared';

/** Подвал сайта с дополнительными ссылками и сведениями о проекте. */
@Component({
  selector: 'wm-footer',
  imports: [RouterLink, SvgComponent, TranslatePipe],
  templateUrl: './footer.component.html',
  styleUrl: './footer.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FooterComponent {
  readonly language = inject(I18nService).language;
  protected readonly privacyNotice = inject(PrivacyNoticeService);
}
