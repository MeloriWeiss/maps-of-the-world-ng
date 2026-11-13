import {
  ChangeDetectionStrategy,
  computed,
  Component,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  SurveyEditorStore,
  SURVEY_TYPE_OPTIONS,
} from '@wm/web/data-access/surveys';
import {
  TranslationService,
  TranslatePipe,
  TranslationsDirective,
} from '@wm/web/shared';
import { SurveyFieldsComponent } from '@wm/web/surveys';
import { SURVEY_LIMITS } from '@wm/shared/surveys';
import { SurveyResultsComponent } from './survey-results/survey-results.component';
import {
  UnsavedChangesDirective,
  InputComponent,
  TextareaComponent,
  SelectComponent,
  SelectOptionComponent,
  CheckboxComponent,
  TabsComponent,
  ConfirmationModalComponent,
  ModalService,
} from '@wm/web/common-ui';
import type { TabItem } from '@wm/web/common-ui';
import { finalize, take } from 'rxjs';

/** Редактор черновика и контейнер независимых вкладок ответов и статистики. */
@Component({
  selector: 'wm-admin-survey-details',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    TranslatePipe,
    TranslationsDirective,
    SurveyFieldsComponent,
    SurveyResultsComponent,
    UnsavedChangesDirective,
    InputComponent,
    TextareaComponent,
    SelectComponent,
    SelectOptionComponent,
    CheckboxComponent,
    TabsComponent,
  ],
  providers: [SurveyEditorStore],
  templateUrl: './survey-details.component.html',
  styleUrl: './survey-details.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SurveyDetailsComponent {
  readonly store = inject(SurveyEditorStore);
  readonly #translations = inject(TranslationService);
  readonly #modal = inject(ModalService);
  readonly #router = inject(Router);
  readonly #destroy = inject(DestroyRef);
  readonly #id = inject(ActivatedRoute).snapshot.paramMap.get('id');
  readonly types = SURVEY_TYPE_OPTIONS;
  readonly limits = SURVEY_LIMITS;
  readonly tab = signal('questions');
  readonly preview = signal(false);
  readonly publicationConfirmationOpen = signal(false);
  readonly tabs = computed<TabItem[]>(() => {
    const tabs = [
      {
        id: 'questions',
        label: this.#translations.translate('surveys.questions'),
      },
    ];
    if (this.store.survey())
      tabs.push(
        {
          id: 'responses',
          label: this.#translations.translate('surveys.responses'),
        },
        {
          id: 'statistics',
          label: this.#translations.translate('surveys.statistics'),
        },
      );
    return tabs;
  });

  /** Сопоставляет строковый контракт общего select с допустимым типом вопроса. */
  changeType(id: string, value: string) {
    const type = this.types.find((type) => type.value === value);
    if (type) this.store.type(id, type.value);
  }
  constructor() {
    if (this.#id) this.store.load(this.#id);
  }
  save() {
    if (this.store.pending() || this.store.locked()) return;
    this.store
      .save()
      .pipe(takeUntilDestroyed(this.#destroy))
      .subscribe({
        next: (survey) => {
          if (!this.#id)
            void this.#router.navigate(['/admin/surveys', survey.id], {
              replaceUrl: true,
            });
        },
        error: () => undefined,
      });
  }
  /** Предупреждает о необратимой блокировке определения перед первой публикацией. */
  changeAvailability() {
    const survey = this.store.survey();
    if (
      !survey ||
      this.store.pending() ||
      this.store.dirty() ||
      this.publicationConfirmationOpen()
    )
      return;

    if (survey.publishedAt) {
      this.store.availability();
      return;
    }

    this.publicationConfirmationOpen.set(true);
    this.#modal
      .show<boolean>(ConfirmationModalComponent, {
        title: this.#translations.translate('surveys.publishTitle', {
          name: survey.title,
        }),
        subtitle: this.#translations.translate('surveys.publishWarning'),
        agreeBtnText: this.#translations.translate('surveys.publishConfirm'),
        rejectBtnText: this.#translations.translate('surveys.cancel'),
      })
      .pipe(
        take(1),
        takeUntilDestroyed(this.#destroy),
        finalize(() => this.publicationConfirmationOpen.set(false)),
      )
      .subscribe((confirmed) => {
        if (
          confirmed &&
          this.store.survey()?.id === survey.id &&
          !this.store.locked()
        ) {
          this.store.availability();
        }
      });
  }

  /** Контракт общего guard: опубликованный опрос не имеет редактируемого состояния. */
  hasChanges() {
    return this.store.dirty();
  }
}
