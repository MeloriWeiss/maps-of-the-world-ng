import { SURVEY_LIMITS, SURVEY_RATING_VALUES } from '@wm/shared/surveys';
import { computed, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, EMPTY, Subject, switchMap, tap } from 'rxjs';
import type { Observable } from 'rxjs';
import type {
  Survey,
  SurveyFilters,
  SurveyPage,
  SurveyResponse,
  SurveyStats,
} from '@wm/shared/surveys';
import { SurveysApiService } from '../services/surveys-api.service';
import { surveyError } from '../utils/survey-error';

/** Независимый экземпляр для каждой вкладки сохраняет собственные фильтры. */
@Injectable()
export class SurveyResultsStore {
  readonly #api = inject(SurveysApiService);
  readonly #requests = new Subject<void>();
  readonly survey = signal<Survey | null>(null);
  readonly statisticsMode = signal(false);
  readonly filters = signal<SurveyFilters>({
    page: 1,
    audience: 'all',
    search: '',
  });
  readonly data = signal<SurveyPage<SurveyResponse>>({
    items: [],
    total: 0,
    page: 1,
    pageSize: SURVEY_LIMITS.pageSize,
  });
  readonly stats = signal<SurveyStats | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly rows = computed(() =>
    this.data().items.map((response) => ({
      ...response,
      answers:
        this.survey()?.questions.map((q) => {
          const values =
            response.answers.find((answer) => answer.questionId === q.id)
              ?.values ?? [];
          return {
            questionId: q.id,
            title: q.title,
            text: values
              .map(
                (value) =>
                  q.options.find((option) => option.id === value)?.label ??
                  value,
              )
              .join(', '),
          };
        }) ?? [],
    })),
  );
  readonly questionStats = computed(
    () =>
      this.survey()?.questions.map((q) => {
        const stats = this.stats()?.questions.find(
          (item) => item.questionId === q.id,
        );
        const options =
          q.type === 'rating'
            ? SURVEY_RATING_VALUES.map((id) => ({ id, label: id }))
            : q.options;
        return {
          ...q,
          answered: stats?.answered ?? 0,
          options: options.map((option) => {
            const count =
              stats?.options.find((item) => item.value === option.id)?.count ??
              0;
            return {
              ...option,
              count,
              percent: stats?.answered
                ? Math.round((count * 100) / stats.answered)
                : 0,
            };
          }),
        };
      }) ?? [],
  );

  constructor() {
    this.#requests
      .pipe(
        switchMap(() => {
          const survey = this.survey();
          if (!survey) return EMPTY;
          this.loading.set(true);
          this.error.set('');
          const request: Observable<unknown> = this.statisticsMode()
            ? this.#api
                .statistics(survey.id, this.filters())
                .pipe(tap((stats) => this.stats.set(stats)))
            : this.#api
                .responses(survey.id, this.filters())
                .pipe(tap((data) => this.data.set(data)));
          return request.pipe(
            tap(() => this.loading.set(false)),
            catchError((error) => {
              this.error.set(surveyError(error));
              this.loading.set(false);
              return EMPTY;
            }),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe();
  }
  load(patch: SurveyFilters = {}) {
    this.filters.update((filters) => ({ ...filters, ...patch }));
    this.#requests.next();
  }
}
