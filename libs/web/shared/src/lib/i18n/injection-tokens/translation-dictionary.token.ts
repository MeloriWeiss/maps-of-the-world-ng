import { InjectionToken } from '@angular/core';
import type { Signal } from '@angular/core';
import type { LoadedTranslationDictionary } from '@wm/shared/i18n';

/** Реактивный объединённый словарь текущего и родительских DI-контекстов. */
export const TRANSLATION_DICTIONARY = new InjectionToken<
  Signal<LoadedTranslationDictionary>
>('TRANSLATION_DICTIONARY');
