import { DestroyRef, inject, Pipe, PipeTransform } from '@angular/core';
import { DEFAULT_LANGUAGE, translate } from '@wm/shared/i18n';
import type { TranslationParams } from '@wm/shared/i18n';
import { I18nService } from '../services/i18n.service';
import { TRANSLATION_DICTIONARY } from '../injection-tokens/translation-dictionary.token';
import type { TranslationPipeCache } from './translate.pipe.types';
import { TranslationScope } from '../services/translation-scope';

/**
 * Переводит ключ словаря ближайшего DI-контекста на текущий язык.
 *
 * Нечистый pipe читает signal при проверке шаблона, связывая OnPush-представление
 * со сменой языка. Словарь предоставляется через provideTranslations и остаётся
 * реактивным. Результат кешируется по словарю, ключу, языку и ссылке на параметры;
 * при изменении параметров потребители должны передавать новый объект.
 */
@Pipe({ name: 'translate', standalone: true, pure: false })
export class TranslatePipe implements PipeTransform {
  readonly #i18n = inject(I18nService);
  readonly #dictionary = inject(TRANSLATION_DICTIONARY);
  readonly #scope = inject(TranslationScope);
  #cache: TranslationPipeCache | undefined;

  constructor() {
    this.#i18n.activate(this.#scope, inject(DestroyRef));
  }

  transform(
    key: string | null | undefined,
    params?: TranslationParams,
  ): string {
    if (!key) return '';

    const language = this.#i18n.language();
    const dictionary = this.#dictionary();
    if (
      dictionary[language]?.[key] === undefined &&
      dictionary[DEFAULT_LANGUAGE]?.[key] === undefined &&
      !this.#scope.ready()
    ) {
      return '';
    }

    const cache = this.#cache;

    if (
      cache &&
      cache.key === key &&
      cache.language === language &&
      cache.dictionary === dictionary &&
      cache.params === params
    ) {
      return cache.value;
    }

    const value = translate(key, dictionary, language, params);
    this.#cache = { key, language, dictionary, params, value };

    return value;
  }
}
