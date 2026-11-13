import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { switchMap } from 'rxjs';
import { API_CONFIG, BYPASS_GLOBAL_ERROR } from '../../shared';
import type {
  AvailableSurvey,
  Survey,
  SurveyAnswer,
  SurveyDraft,
  SurveyFilters,
  SurveyPage,
  SurveyResponse,
  SurveyStats,
} from '@wm/shared/surveys';

/** HTTP-контракт опросников. Состояние форм и сценарии принадлежат stores. */
@Injectable({ providedIn: 'root' })
export class SurveysApiService {
  readonly #http = inject(HttpClient);
  readonly #base = `${inject(API_CONFIG).baseUrl}surveys`;
  readonly #admin = `${inject(API_CONFIG).baseUrl}admin/surveys`;

  available() {
    return this.#http.get<AvailableSurvey[]>(this.#base, this.#options());
  }
  submit(id: string, answers: SurveyAnswer[]) {
    return this.#http.post<{ thankYou: string }>(
      `${this.#base}/${id}/responses`,
      { answers },
      this.#options(),
    );
  }
  list(filters: SurveyFilters) {
    return this.#http.get<SurveyPage<Survey>>(
      this.#admin,
      this.#options(filters),
    );
  }
  details(id: string) {
    return this.#http.get<Survey>(`${this.#admin}/${id}`, this.#options());
  }
  save(draft: SurveyDraft, id?: string) {
    const request = id
      ? this.#http.patch<{ id: string }>(
          `${this.#admin}/${id}`,
          draft,
          this.#options(),
        )
      : this.#http.post<{ id: string }>(this.#admin, draft, this.#options());
    return request.pipe(switchMap((survey) => this.details(survey.id)));
  }
  availability(id: string, active: boolean) {
    return this.#http
      .patch(`${this.#admin}/${id}/availability`, { active }, this.#options())
      .pipe(switchMap(() => this.details(id)));
  }
  remove(id: string) {
    return this.#http.delete(`${this.#admin}/${id}`, this.#options());
  }
  responses(id: string, filters: SurveyFilters) {
    return this.#http.get<SurveyPage<SurveyResponse>>(
      `${this.#admin}/${id}/responses`,
      this.#options(filters),
    );
  }
  statistics(id: string, filters: SurveyFilters) {
    return this.#http.get<SurveyStats>(
      `${this.#admin}/${id}/statistics`,
      this.#options(filters),
    );
  }
  #options(filters: SurveyFilters = {}) {
    let params = new HttpParams();
    for (const [key, value] of Object.entries(filters))
      if (value !== undefined && value !== '')
        params = params.set(key, String(value));
    return {
      params,
      withCredentials: true,
      context: new HttpContext().set(BYPASS_GLOBAL_ERROR, true),
    };
  }
}
