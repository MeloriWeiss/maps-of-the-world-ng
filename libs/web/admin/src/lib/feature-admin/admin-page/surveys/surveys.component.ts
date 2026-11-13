import {
  InputComponent,
  SelectComponent,
  SelectOptionComponent,
} from '@wm/web/common-ui';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';
import { ConfirmationModalComponent, ModalService } from '@wm/web/common-ui';
import { SurveyListStore } from '@wm/web/data-access/surveys';
import {
  TranslationService,
  TranslatePipe,
  TranslationsDirective,
} from '@wm/web/shared';
import type { Survey } from '@wm/shared/surveys';
import { take } from 'rxjs';

/** Список опросников, фильтры статуса и подтверждаемое удаление с ответами. */
@Component({
  selector: 'wm-admin-surveys',
  standalone: true,
  imports: [
    InputComponent,
    SelectComponent,
    SelectOptionComponent,
    FormsModule,
    RouterLink,
    DatePipe,
    TranslatePipe,
    TranslationsDirective,
  ],
  providers: [SurveyListStore],
  templateUrl: './surveys.component.html',
  styleUrl: './surveys.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SurveysComponent {
  readonly store = inject(SurveyListStore);
  readonly #modal = inject(ModalService);
  readonly #translations = inject(TranslationService);
  readonly #destroy = inject(DestroyRef);
  search = '';
  status = 'all';
  constructor() {
    this.store.load();
  }
  remove(survey: Survey) {
    this.#modal
      .show<boolean>(ConfirmationModalComponent, {
        title: this.#translations.translate('surveys.deleteTitle', {
          name: survey.title,
        }),
        subtitle: this.#translations.translate('surveys.deleteWarning'),
        agreeBtnText: this.#translations.translate('surveys.delete'),
        rejectBtnText: this.#translations.translate('surveys.cancel'),
      })
      .pipe(take(1), takeUntilDestroyed(this.#destroy))
      .subscribe((confirmed) => {
        if (confirmed) this.store.remove(survey);
      });
  }
}
