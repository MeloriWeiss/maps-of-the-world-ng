import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import {
  catchError,
  EMPTY,
  finalize,
  Subject,
  switchMap,
  takeUntil,
  tap,
} from 'rxjs';
import type { AvailableSurvey, SurveyAnswer } from '@wm/shared/surveys';
import { SurveysApiService } from '../services/surveys-api.service';
import { surveyError } from '../utils/survey-error';

/** Серверный список непройденных форм и несохранённый ответ текущего посетителя. */
@Injectable({ providedIn: 'root' })
export class SurveysStore {
  readonly #api = inject(SurveysApiService);
  readonly #destroyRef = inject(DestroyRef);
  readonly #reload = new Subject<void>();
  readonly #identityChanged = new Subject<void>();
  readonly available = signal<AvailableSurvey[]>([]);
  readonly selected = signal<AvailableSurvey | null>(null);
  readonly values = signal<Record<string, string[]>>({});
  readonly pending = signal(false);
  readonly error = signal('');
  readonly thankYou = signal('');

  constructor() {
    this.#reload
      .pipe(
        switchMap(() =>
          this.#api.available().pipe(
            tap((items) => this.available.set(items)),
            catchError(() => {
              this.available.set([]);
              return EMPTY;
            }),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe();
  }
  refresh() {
    this.#reload.next();
  }
  /** При смене аккаунта не переносит введённые ответы следующему пользователю устройства. */
  reset() {
    this.#identityChanged.next();
    this.pending.set(false);
    this.selected.set(null);
    this.values.set({});
    this.error.set('');
    this.thankYou.set('');
    this.available.set([]);
    this.refresh();
  }
  open(survey: AvailableSurvey) {
    if (this.selected()?.id !== survey.id) this.values.set({});
    this.selected.set(survey);
    this.error.set('');
    this.thankYou.set('');
  }
  setAnswer(answer: SurveyAnswer) {
    this.values.update((values) => ({
      ...values,
      [answer.questionId]: answer.values,
    }));
  }
  submit() {
    const survey = this.selected();
    if (!survey || this.pending()) return;
    if (
      survey.questions.some(
        (q) =>
          q.required &&
          !(this.values()[q.id] ?? []).some((value) => value.trim()),
      )
    ) {
      this.error.set('surveys.required');
      return;
    }
    this.pending.set(true);
    this.error.set('');
    this.#api
      .submit(
        survey.id,
        survey.questions.map((q) => ({
          questionId: q.id,
          values: this.values()[q.id] ?? [],
        })),
      )
      .pipe(
        takeUntil(this.#identityChanged),
        takeUntilDestroyed(this.#destroyRef),
        finalize(() => this.pending.set(false)),
      )
      .subscribe({
        next: (result) => {
          this.pending.set(false);
          this.available.update((items) =>
            items.filter((item) => item.id !== survey.id),
          );
          this.thankYou.set(result.thankYou || 'surveys.thanks');
          this.selected.set(null);
          this.values.set({});
        },
        error: (error) => {
          this.pending.set(false);
          this.error.set(surveyError(error));
          if (
            error instanceof HttpErrorResponse &&
            [404, 409].includes(error.status)
          ) {
            this.available.update((items) =>
              items.filter((item) => item.id !== survey.id),
            );
          }
        },
      });
  }
}
