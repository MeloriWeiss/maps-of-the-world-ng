import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';
import type { PublishedConsent } from '@wm/shared/legal';
import { LegalDocumentPageComponent } from '../legal-document-page/legal-document-page.component';

/** Отображает серверную редакцию и состояния запроса; повторную загрузку поручает странице. */
@Component({
  selector: 'wm-legal-document-view',
  standalone: true,
  imports: [LegalDocumentPageComponent],
  templateUrl: './legal-document-view.component.html',
  styleUrl: './legal-document-view.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LegalDocumentViewComponent {
  readonly title = input.required<string>();
  readonly document = input<PublishedConsent | null>(null);
  readonly loading = input(false);
  readonly error = input('');
  readonly retry = output<void>();
}
