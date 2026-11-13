import { HttpErrorResponse } from '@angular/common/http';

/** Сохраняет понятные ошибки валидации; внутренние ошибки сервера заменяет общей подписью. */
export function surveyError(error: unknown) {
  if (
    error instanceof HttpErrorResponse &&
    [400, 401, 403, 404, 409].includes(error.status)
  ) {
    const body: unknown = error.error;
    if (
      body &&
      typeof body === 'object' &&
      'message' in body &&
      typeof body.message === 'string'
    )
      return body.message;
  }
  return 'surveys.error';
}
