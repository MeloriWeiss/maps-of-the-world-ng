import { computed, DestroyRef, inject, Injectable } from '@angular/core';
import {
  combineLatest,
  defer,
  distinctUntilChanged,
  filter,
  finalize,
  map,
  startWith,
} from 'rxjs';
import { TranslationScope } from './translation-scope';
import { translate } from '@wm/shared/i18n';
import type { AppLanguage, TranslationParams } from '@wm/shared/i18n';
import { TRANSLATION_DICTIONARY } from '../injection-tokens/translation-dictionary.token';
import { I18nService } from './i18n.service';

/**
 * Переводит сообщения ближайшего scope через API в стиле Transloco.
 *
 * Экземпляр создаётся каждым provideTranslations: дочерний scope получает свой
 * реактивный объединённый словарь, а язык остаётся общим для приложения.
 * Словарь загружается при создании сервиса; представление ожидает его через wmTranslations.
 */
@Injectable()
export class TranslationService {
  readonly #i18n = inject(I18nService);
  readonly #dictionary = inject(TRANSLATION_DICTIONARY);
  readonly #scope = inject(TranslationScope);
  readonly ready = this.#scope.ready;
  readonly loading = this.#scope.loading;
  readonly error = this.#scope.error;

  constructor() {
    void this.prepare().catch(() => undefined);
  }

  /** Ожидает словари для ранних потребителей, работающих параллельно с bootstrap. */
  prepare() {
    return this.#i18n.prepareScope(this.#scope);
  }

  /** Повторяет загрузку словарей встроенного компонента после ошибки. */
  retry() {
    void this.#i18n.prepareScope(this.#scope).catch(() => undefined);
  }

  /** Возвращает перевод на момент вызова; для обновляемого представления используйте реактивный API. */
  translate(
    key: string,
    params?: TranslationParams,
    language: AppLanguage = this.#i18n.language(),
  ): string {
    return translate(key, this.#dictionary(), language, params);
  }

  /** Ожидает готовности словаря, выдаёт перевод и повторяет его при смене языка. */
  selectTranslate(key: string, params?: TranslationParams) {
    return defer(() => {
      const release = this.#i18n.register(this.#scope);
      void this.prepare().catch(() => undefined);
      return combineLatest([
        this.#i18n.languageChanges$.pipe(startWith(this.#i18n.language())),
        this.#scope.changes$.pipe(startWith(this.#dictionary())),
      ]).pipe(
        filter(() => this.ready()),
        map(() => this.translate(key, params)),
        distinctUntilChanged(),
        finalize(release),
      );
    });
  }

  /**
   * Создаёт signal в injection context потребителя (поле или конструктор компонента).
   * Удерживает scope до уничтожения потребителя; до готовности возвращает пустую строку.
   */
  translateSignal(key: string, params?: TranslationParams) {
    this.#i18n.activate(this.#scope, inject(DestroyRef));
    return computed(() => (this.ready() ? this.translate(key, params) : ''));
  }
}
