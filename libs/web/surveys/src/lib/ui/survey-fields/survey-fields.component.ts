import {
  InputComponent,
  TextareaComponent,
  SelectComponent,
  SelectOptionComponent,
  CheckboxComponent,
} from '@wm/web/common-ui';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@wm/web/shared';
import { SURVEY_LIMITS, SURVEY_RATING_VALUES } from '@wm/shared/surveys';
import type { SurveyAnswer, SurveyDraft } from '@wm/shared/surveys';

/** Представляет форму опроса и предпросмотр; данные и отправка принадлежат владельцу. */
@Component({
  selector: 'wm-survey-fields',
  standalone: true,
  imports: [
    FormsModule,
    TranslatePipe,
    InputComponent,
    TextareaComponent,
    SelectComponent,
    SelectOptionComponent,
    CheckboxComponent,
  ],
  templateUrl: './survey-fields.component.html',
  styleUrl: './survey-fields.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SurveyFieldsComponent {
  readonly survey = input.required<SurveyDraft>();
  readonly values = input<Record<string, string[]>>({});
  readonly disabled = input(false);
  readonly answer = output<SurveyAnswer>();
  readonly limits = SURVEY_LIMITS;
  readonly questions = computed(() =>
    this.survey().questions.map((q) => ({
      ...q,
      value: this.values()[q.id]?.[0] ?? '',
      options: (q.type === 'rating'
        ? SURVEY_RATING_VALUES.map((id) => ({ id, label: id }))
        : q.options
      ).map((option) => ({
        ...option,
        checked: this.values()[q.id]?.includes(option.id) ?? false,
      })),
    })),
  );
  single(questionId: string, value: string) {
    this.answer.emit({ questionId, values: value ? [value] : [] });
  }
  multiple(questionId: string, optionId: string, checked: boolean) {
    const current = this.values()[questionId] ?? [];
    this.answer.emit({
      questionId,
      values: checked
        ? [...new Set([...current, optionId])]
        : current.filter((value) => value !== optionId),
    });
  }
}
