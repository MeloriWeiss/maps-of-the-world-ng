import { TranslationService } from '../i18n/services/translation.service';
import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { catchError, from, map, mergeMap, of, throwError } from 'rxjs';
import { inject } from '@angular/core';
import { ErrorToastComponent, ToastService } from '@wm/web/common-ui';
import { BYPASS_GLOBAL_ERROR } from '@wm/web/data-access/shared';

/** Обрабатывает общие HTTP-ошибки приложения. */
export const globalHttpErrorInterceptor: HttpInterceptorFn = (req, next) => {
  const translations = inject(TranslationService);
  const toastService = inject(ToastService);

  return next(req).pipe(
    catchError((error: HttpErrorResponse) => {
      const bypassGlobal = req.context.get(BYPASS_GLOBAL_ERROR);

      if (bypassGlobal) return throwError(() => error);

      // При холодном старте HTTP и common загружаются параллельно. Не показываем
      // ключи вместо сообщений и не подменяем исходную HTTP-ошибку ошибкой импорта.
      const ready$ = translations.ready()
        ? of(true)
        : from(translations.prepare()).pipe(
            map(() => true),
            catchError(() => of(false)),
          );

      return ready$.pipe(
        mergeMap((ready) => {
          if (ready) {
            let message = error.error?.message ?? error.message;
            const statusCode = error.error?.statusCode ?? error.status;

            switch (statusCode) {
              case 502:
              case 503:
              case 504:
                message = translations.translate('common.http.unavailable');
                break;
              case 413:
                message = translations.translate('common.http.fileTooLarge');
                break;
            }

            toastService.show(ErrorToastComponent, { message });
          }

          return throwError(() => error);
        }),
      );
    }),
  );
};
