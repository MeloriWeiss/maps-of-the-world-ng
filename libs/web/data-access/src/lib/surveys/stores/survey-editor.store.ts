import {
  computed,
  DestroyRef,
  inject,
  Injectable,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, tap } from 'rxjs';
import { SURVEY_LIMITS } from '@wm/shared/surveys';
import type {
  Survey,
  SurveyDraft,
  SurveyQuestion,
  SurveyQuestionType,
} from '@wm/shared/surveys';
import { SurveysApiService } from '../services/surveys-api.service';
import { SurveysStore } from './surveys.store';
import { emptySurvey, SURVEY_TYPE_OPTIONS } from '../consts/survey-editor';
import { surveyError } from '../utils/survey-error';

/** Владеет черновиком конструктора и состояниями его сохранения и публикации. */
@Injectable()
export class SurveyEditorStore {
  readonly #api = inject(SurveysApiService);
  readonly #public = inject(SurveysStore);
  readonly #destroyRef = inject(DestroyRef);
  readonly survey = signal<Survey | null>(null);
  readonly draft = signal<SurveyDraft>(emptySurvey());
  readonly loading = signal(false);
  readonly ready = signal(true);
  readonly pending = signal(false);
  readonly error = signal('');
  readonly dirty = signal(false);
  readonly locked = computed(() => !!this.survey()?.publishedAt);
  readonly questions = computed(() =>
    this.draft().questions.map((q) => ({
      ...q,
      choices:
        SURVEY_TYPE_OPTIONS.find((type) => type.value === q.type)?.choices ??
        false,
    })),
  );

  load(id: string) {
    this.loading.set(true);
    this.ready.set(false);
    this.error.set('');
    this.#api
      .details(id)
      .pipe(
        takeUntilDestroyed(this.#destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (survey) => this.#accept(survey),
        error: (error) => this.error.set(surveyError(error)),
      });
  }
  change(patch: Partial<Omit<SurveyDraft, 'questions'>>) {
    if (this.locked()) return;
    this.draft.update((draft) => ({ ...draft, ...patch }));
    this.dirty.set(true);
  }
  addQuestion() {
    if (
      this.locked() ||
      this.draft().questions.length >= SURVEY_LIMITS.questions
    )
      return;
    this.draft.update((draft) => ({
      ...draft,
      questions: [
        ...draft.questions,
        {
          id: crypto.randomUUID(),
          title: '',
          type: 'text',
          required: true,
          options: [],
        },
      ],
    }));
    this.dirty.set(true);
  }
  question(id: string, patch: Partial<SurveyQuestion>) {
    if (this.locked()) return;
    this.draft.update((draft) => ({
      ...draft,
      questions: draft.questions.map((q) =>
        q.id === id ? { ...q, ...patch } : q,
      ),
    }));
    this.dirty.set(true);
  }
  type(id: string, type: SurveyQuestionType) {
    const question = this.draft().questions.find((q) => q.id === id);
    if (!question) return;
    const choices = SURVEY_TYPE_OPTIONS.find(
      (option) => option.value === type,
    )?.choices;
    this.question(id, {
      type,
      options: choices
        ? question.options.length
          ? question.options
          : [
              { id: crypto.randomUUID(), label: '' },
              { id: crypto.randomUUID(), label: '' },
            ]
        : [],
    });
  }
  removeQuestion(id: string) {
    if (this.locked()) return;
    this.draft.update((draft) => ({
      ...draft,
      questions: draft.questions.filter((q) => q.id !== id),
    }));
    this.dirty.set(true);
  }
  move(id: string, offset: number) {
    if (this.locked()) return;
    const questions = [...this.draft().questions];
    const index = questions.findIndex((q) => q.id === id);
    const target = index + offset;
    if (index < 0 || target < 0 || target >= questions.length) return;
    [questions[index], questions[target]] = [
      questions[target],
      questions[index],
    ];
    this.draft.update((draft) => ({ ...draft, questions }));
    this.dirty.set(true);
  }
  option(questionId: string, optionId: string, label: string) {
    const q = this.draft().questions.find((q) => q.id === questionId);
    if (q)
      this.question(questionId, {
        options: q.options.map((o) =>
          o.id === optionId ? { ...o, label } : o,
        ),
      });
  }
  addOption(id: string) {
    const q = this.draft().questions.find((q) => q.id === id);
    if (q && q.options.length < SURVEY_LIMITS.options)
      this.question(id, {
        options: [...q.options, { id: crypto.randomUUID(), label: '' }],
      });
  }
  removeOption(questionId: string, optionId: string) {
    const q = this.draft().questions.find((q) => q.id === questionId);
    if (q)
      this.question(questionId, {
        options: q.options.filter((o) => o.id !== optionId),
      });
  }
  save() {
    this.pending.set(true);
    this.error.set('');
    return this.#api.save(this.draft(), this.survey()?.id).pipe(
      tap({
        next: (survey) => this.#accept(survey),
        error: (error) => this.error.set(surveyError(error)),
      }),
      finalize(() => this.pending.set(false)),
    );
  }
  availability() {
    const survey = this.survey();
    if (!survey || this.pending() || this.dirty()) return;
    this.pending.set(true);
    this.error.set('');
    this.#api
      .availability(survey.id, !survey.active)
      .pipe(
        takeUntilDestroyed(this.#destroyRef),
        finalize(() => this.pending.set(false)),
      )
      .subscribe({
        next: (survey) => {
          this.#accept(survey);
          this.#public.refresh();
        },
        error: (error) => this.error.set(surveyError(error)),
      });
  }
  #accept(survey: Survey) {
    this.ready.set(true);
    this.survey.set(survey);
    this.draft.set({
      title: survey.title,
      description: survey.description,
      thankYou: survey.thankYou,
      authenticatedOnly: survey.authenticatedOnly,
      questions: survey.questions,
    });
    this.dirty.set(false);
  }
}
