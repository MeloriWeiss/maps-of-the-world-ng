import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LegalDocumentPageComponent } from '../../feature-legal-documents/legal-document-page/legal-document-page.component';
import { legalDocuments } from '@wm/shared/legal';

/** Представляет политику обработки ПД с явно отмеченными неподтверждёнными условиями. */
@Component({
  selector: 'wm-privacy-page',
  standalone: true,
  imports: [RouterLink, LegalDocumentPageComponent],
  templateUrl: './privacy-page.component.html',
  styleUrl: './privacy-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PrivacyPageComponent {
  protected readonly details = legalDocuments;
}
