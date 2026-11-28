import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { LEGAL_DOCUMENT_KEYS } from '@wm/shared/legal';
import { ConsentDocumentStore } from '@wm/web/data-access/legal';
import { LegalDocumentViewComponent } from '../legal-document-view/legal-document-view.component';

/** Показывает опубликованный сервером текст либо неизменяемую архивную редакцию по ссылке. */
@Component({
  selector: 'wm-terms-page',
  standalone: true,
  imports: [LegalDocumentViewComponent],
  providers: [ConsentDocumentStore],
  templateUrl: './terms-page.component.html',
  styleUrl: './terms-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TermsPageComponent {
  readonly document = inject(ConsentDocumentStore);
  readonly #route = inject(ActivatedRoute);

  constructor() {
    this.#route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      this.document.load(params.get('version'), LEGAL_DOCUMENT_KEYS.termsOfUse);
    });
  }

  retry() {
    this.document.load(
      this.#route.snapshot.queryParamMap.get('version'),
      LEGAL_DOCUMENT_KEYS.termsOfUse,
    );
  }
}
