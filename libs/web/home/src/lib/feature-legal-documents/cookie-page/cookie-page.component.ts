import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PrivacyNoticeService } from '@wm/web/shared';
import { LegalDocumentPageComponent } from '../legal-document-page/legal-document-page.component';

/** Публикует правила cookies и браузерных хранилищ отдельно от остальных документов. */
@Component({
  selector: 'wm-cookie-page',
  standalone: true,
  imports: [RouterLink, LegalDocumentPageComponent],
  templateUrl: './cookie-page.component.html',
  styleUrl: './cookie-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CookiePageComponent {
  protected readonly notice = inject(PrivacyNoticeService);
}
