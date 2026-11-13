import { HttpErrorResponse } from '@angular/common/http';

/** Показывает ожидаемые ошибки проверки прав/данных, не выводя внутренние ошибки сервера. */
export function texturePackError(error: unknown, fallback: string) {
  if (
    !(error instanceof HttpErrorResponse) ||
    ![400, 403, 404, 409].includes(error.status)
  )
    return fallback;
  const body: unknown = error.error;
  return body &&
    typeof body === 'object' &&
    'message' in body &&
    typeof body.message === 'string'
    ? body.message.slice(0, 500)
    : fallback;
}
