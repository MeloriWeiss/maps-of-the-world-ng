import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ConsentDocumentStore } from '@wm/web/data-access/legal';
import { LegalDocumentViewComponent } from '../legal-document-view/legal-document-view.component';

/** Показывает опубликованный сервером текст либо неизменяемую архивную редакцию по ссылке. */
@Component({
  selector: 'wm-personal-data-consent-page',
  standalone: true,
  imports: [LegalDocumentViewComponent],
  providers: [ConsentDocumentStore],
  templateUrl: './personal-data-consent-page.component.html',
  styleUrl: './personal-data-consent-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PersonalDataConsentPageComponent {
  readonly document = inject(ConsentDocumentStore);
  readonly #route = inject(ActivatedRoute);

  constructor() {
    this.#route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      this.document.load(params.get('version'));
    });
  }

  retry() {
    this.document.load(this.#route.snapshot.queryParamMap.get('version'));
  }
}
