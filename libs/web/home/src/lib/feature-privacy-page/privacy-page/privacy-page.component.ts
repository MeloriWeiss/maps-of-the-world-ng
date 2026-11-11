import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { PrivacyNoticeService } from '@wm/web/shared';
import { RouterLink } from '@angular/router';

/** Представляет временную страницу политики, не подменяя её окончательный текст. */
@Component({
  selector: 'wm-privacy-page',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './privacy-page.component.html',
  styleUrl: './privacy-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PrivacyPageComponent {
  protected readonly notice = inject(PrivacyNoticeService);
}
