import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  inject,
  OnDestroy,
  output,
} from '@angular/core';
import { A11yModule } from '@angular/cdk/a11y';
import { RouterLink } from '@angular/router';
import { BaseModalComponent, ModalService } from '@wm/web/common-ui';
import { SurveysStore } from '@wm/web/data-access/surveys';
import {
  provideComponentTranslations,
  TranslatePipe,
  TranslationsDirective,
} from '@wm/web/shared';
import { SURVEYS_TRANSLATIONS } from '../../../i18n/surveys-translations';
import { SurveyFieldsComponent } from '../../../ui/survey-fields/survey-fields.component';

/** Список активных опросов и форма. Закрытие сохраняет ввод до смены посетителя. */
@Component({
  selector: 'wm-survey-modal',
  standalone: true,
  imports: [
    BaseModalComponent,
    A11yModule,
    RouterLink,
    SurveyFieldsComponent,
    TranslatePipe,
    TranslationsDirective,
  ],
  providers: [provideComponentTranslations(SURVEYS_TRANSLATIONS)],
  templateUrl: './survey-modal.component.html',
  styleUrl: './survey-modal.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SurveyModalComponent implements OnDestroy {
  readonly store = inject(SurveysStore);
  readonly #modal = inject(ModalService);
  readonly closed = output<void>();
  @HostListener('keydown.escape', ['$event'])
  close(event?: Event) {
    event?.stopPropagation();
    if (!this.store.pending()) this.#modal.close(this);
  }
  ngOnDestroy() {
    this.closed.emit();
  }
}
