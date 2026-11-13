import { inject } from '@angular/core';
import type { Provider } from '@angular/core';
import type { TranslationLoaders } from '@wm/shared/i18n';
import { TRANSLATION_DICTIONARY } from '../injection-tokens/translation-dictionary.token';
import { TranslationScope } from '../services/translation-scope';
import { TranslationLoaderService } from '../services/translation-loader.service';
import { I18nService } from '../services/i18n.service';
import { TranslationService } from '../services/translation.service';

/** Предоставляет ленивый scope; потребители автоматически загружают и активируют его. */
export function provideTranslations(loaders: TranslationLoaders): Provider[] {
  return [
    {
      provide: TranslationScope,
      useFactory: () => {
        const parent = inject(TranslationScope, {
          skipSelf: true,
          optional: true,
        });
        return parent?.loaders === loaders
          ? parent
          : new TranslationScope(
              loaders,
              parent,
              inject(I18nService).language,
              inject(TranslationLoaderService),
            );
      },
    },
    {
      provide: TRANSLATION_DICTIONARY,
      useFactory: () => inject(TranslationScope).dictionary,
    },
    TranslationService,
  ];
}

/**
 * Предоставляет словарь встроенному компоненту с тем же механизмом автоматической загрузки.
 * Шаблон использует wmTranslations для ожидания и повтора без собственного UI загрузки.
 */
export function provideComponentTranslations(
  loaders: TranslationLoaders,
): Provider[] {
  return provideTranslations(loaders);
}
