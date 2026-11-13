import { SURVEY_LIMITS } from '@wm/shared/surveys';
import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, EMPTY, Subject, switchMap, tap } from 'rxjs';
import type { Survey, SurveyFilters, SurveyPage } from '@wm/shared/surveys';
import { SurveysApiService } from '../services/surveys-api.service';
import { surveyError } from '../utils/survey-error';
import { SurveysStore } from './surveys.store';

/** Пагинация списка и удаление явно выбранного опросника. */
@Injectable()
export class SurveyListStore {
  readonly #api = inject(SurveysApiService);
  readonly #public = inject(SurveysStore);
  readonly #destroy = inject(DestroyRef);
  readonly #requests = new Subject<SurveyFilters>();
  readonly filters = signal<SurveyFilters>({
    page: 1,
    search: '',
    status: 'all',
  });
  readonly data = signal<SurveyPage<Survey>>({
    items: [],
    total: 0,
    page: 1,
    pageSize: SURVEY_LIMITS.pageSize,
  });
  readonly loading = signal(false);
  readonly pending = signal(false);
  readonly error = signal('');
  constructor() {
    this.#requests
      .pipe(
        switchMap((filters) => {
          this.loading.set(true);
          this.error.set('');
          return this.#api.list(filters).pipe(
            tap((data) => {
              this.data.set(data);
              this.loading.set(false);
            }),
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
    this.#requests.next(this.filters());
  }
  remove(survey: Survey) {
    if (this.pending()) return;
    this.pending.set(true);
    this.error.set('');
    this.#api
      .remove(survey.id)
      .pipe(takeUntilDestroyed(this.#destroy))
      .subscribe({
        next: () => {
          this.pending.set(false);
          this.load({ page: 1 });
          this.#public.refresh();
        },
        error: (error) => {
          this.pending.set(false);
          this.error.set(surveyError(error));
        },
      });
  }
}
