import {
  InputComponent,
  SelectComponent,
  SelectOptionComponent,
  EmptyStateComponent,
} from '@wm/web/common-ui';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { SurveyResultsStore } from '@wm/web/data-access/surveys';
import { TranslatePipe } from '@wm/web/shared';
import type { Survey } from '@wm/shared/surveys';

/** Вкладка ответов либо статистики с собственным экземпляром фильтров и состояния. */
@Component({
  selector: 'wm-survey-results',
  standalone: true,
  imports: [
    EmptyStateComponent,
    InputComponent,
    SelectComponent,
    SelectOptionComponent,
    FormsModule,
    DatePipe,
    TranslatePipe,
  ],
  providers: [SurveyResultsStore],
  templateUrl: './survey-results.component.html',
  styleUrl: './survey-results.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SurveyResultsComponent {
  readonly survey = input.required<Survey>();
  readonly statistics = input(false);
  readonly fieldPrefix = computed(() =>
    this.statistics() ? 'survey-stats-' : 'survey-responses-',
  );
  readonly visible = input(false);
  readonly store = inject(SurveyResultsStore);
  readonly questionId = signal('');
  readonly options = computed(
    () =>
      this.survey().questions.find((q) => q.id === this.questionId())
        ?.options ?? [],
  );
  search = '';
  audience = 'all';
  from = '';
  to = '';
  optionId = '';
  constructor() {
    effect(() => {
      const survey = this.survey(),
        statistics = this.statistics(),
        visible = this.visible();
      untracked(() => {
        this.store.survey.set(survey);
        this.store.statisticsMode.set(statistics);
        if (visible) this.store.load();
      });
    });
  }
  apply() {
    this.store.load({
      search: this.search,
      audience: this.audience,
      from: this.from ? new Date(this.from).toISOString() : '',
      to: this.to ? new Date(this.to).toISOString() : '',
      questionId: this.questionId(),
      optionId: this.optionId,
      page: 1,
    });
  }
}
