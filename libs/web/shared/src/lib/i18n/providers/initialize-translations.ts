import { DestroyRef, inject } from '@angular/core';
import { DEFAULT_LANGUAGE } from '@wm/shared/i18n';
import { I18nService } from '../services/i18n.service';
import { TranslationScope } from '../services/translation-scope';

/** Готовит common до создания приложения; недоступный сохранённый язык заменяет русским. */
export async function initializeTranslations() {
  const i18n = inject(I18nService);
  const scope = inject(TranslationScope);
  const destroyRef = inject(DestroyRef);
  destroyRef.onDestroy(i18n.register(scope));

  try {
    await i18n.prepareScope(scope);
  } catch {
    await i18n.setLanguage(DEFAULT_LANGUAGE);
    if (!scope.ready())
      throw new Error('Unable to load interface translations');
  }
}
