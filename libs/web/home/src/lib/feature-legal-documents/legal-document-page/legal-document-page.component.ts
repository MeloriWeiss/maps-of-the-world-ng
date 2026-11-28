import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { LegalDocumentHeaderComponent } from '../legal-document-header/legal-document-header.component';

/** Общая оболочка публичного документа. Содержимое и его загрузка принадлежат потребителю. */
@Component({
  selector: 'wm-legal-document-page',
  standalone: true,
  imports: [LegalDocumentHeaderComponent],
  templateUrl: './legal-document-page.component.html',
  styleUrl: './legal-document-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LegalDocumentPageComponent {
  readonly title = input.required<string>();
}
