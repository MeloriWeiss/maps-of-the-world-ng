import { HttpErrorResponse } from '@angular/common/http';

/** Возвращает безопасное сообщение HTTP-ошибки без stack trace и внутренних объектов. */
export function consentError(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    const payload: unknown = error.error;
    if (
      typeof payload === 'object' &&
      payload !== null &&
      'message' in payload
    ) {
      const message = payload.message;
      if (typeof message === 'string') return message;
      if (
        Array.isArray(message) &&
        message.every((item) => typeof item === 'string')
      )
        return message.join('. ');
    }
  }
  return 'Не удалось выполнить действие. Попробуйте ещё раз.';
}
