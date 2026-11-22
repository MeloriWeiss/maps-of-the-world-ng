import { HttpErrorResponse } from '@angular/common/http';

/** Ошибки UI локализуются по ключам; внутренние тексты сервера не раскрываются. */
export function newsError(error: unknown): string {
  if (!(error instanceof HttpErrorResponse)) return 'news.error';
  if (error.status === 404) return 'news.notFound';
  if (error.status === 401 || error.status === 403) return 'news.forbidden';
  if (error.status === 409) return 'news.conflict';
  if (error.status === 400) return 'news.invalid';
  return 'news.error';
}
