import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

/** Общий заголовок и навигация публичных юридических документов. */
@Component({
  selector: 'wm-legal-document-header',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './legal-document-header.component.html',
  styleUrl: './legal-document-header.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LegalDocumentHeaderComponent {
  readonly title = input.required<string>();
}
