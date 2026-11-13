import { DOCUMENT } from '@angular/common';
import { inject, Injectable, signal } from '@angular/core';
import type { DestroyRef } from '@angular/core';
import { ErrorToastComponent, ToastService } from '@wm/web/common-ui';
import { translate } from '@wm/shared/i18n';
import { TranslationScope } from './translation-scope';
import { toObservable } from '@angular/core/rxjs-interop';
import {
  APP_LANGUAGES,
  DEFAULT_LANGUAGE,
  isAppLanguage,
} from '@wm/shared/i18n';
import type { AppLanguage } from '@wm/shared/i18n';
import { BROWSER_STORAGE_KEYS } from '@wm/web/data-access/shared';

/**
 * Хранит реактивное предпочтение языка интерфейса на текущем устройстве.
 *
 * Не меняет маршруты, SEO и язык всего документа. При недоступном хранилище
 * продолжает работать в памяти; без сохранённого выбора использует русский.
 */
@Injectable({ providedIn: 'root' })
export class I18nService {
  readonly #document = inject(DOCUMENT);
  readonly #toast = inject(ToastService);
  readonly #scopes = new Map<TranslationScope, number>();
  #request = 0;
  readonly #switching = signal(false);
  readonly switching = this.#switching.asReadonly();
  readonly #language = signal<AppLanguage>(this.#readLanguage());
  readonly language = this.#language.asReadonly();
  /** Общий поток языка для реактивного API перевода в TypeScript. */
  readonly languageChanges$ = toObservable(this.language);
  readonly languages = APP_LANGUAGES;

  /** Активирует словарь на время жизни потребителя; кеш импортов при освобождении сохраняется. */
  activate(scope: TranslationScope, destroyRef: DestroyRef) {
    const active = this.#scopes.has(scope);
    destroyRef.onDestroy(this.register(scope));
    if (!active) void this.prepareScope(scope).catch(() => undefined);
  }

  /** Удерживает общий или встроенный scope до вызова функции освобождения. */
  register(scope: TranslationScope) {
    this.#scopes.set(scope, (this.#scopes.get(scope) ?? 0) + 1);
    return () => {
      const count = this.#scopes.get(scope) ?? 0;
      if (count <= 1) this.#scopes.delete(scope);
      else this.#scopes.set(scope, count - 1);
    };
  }

  /** Не позволяет завершить подготовку scope с уже устаревшим языком. */
  async prepareScope(scope: TranslationScope) {
    let language: AppLanguage;
    do {
      language = this.language();
      await scope.prepare(language);
    } while (language !== this.language());
  }

  /**
   * Атомарно меняет язык после подготовки активных scope.
   * Последний запрос имеет приоритет; ошибка оставляет рабочий язык и предпочтение.
   */
  async setLanguage(value: string) {
    if (!isAppLanguage(value)) return;
    const request = ++this.#request;
    this.#switching.set(true);

    try {
      let scopes: Set<TranslationScope>;
      do {
        scopes = this.#activeScopes();
        await Promise.all([...scopes].map((scope) => scope.prepare(value)));
        if (request !== this.#request) return;
      } while ([...this.#activeScopes()].some((scope) => !scopes.has(scope)));

      this.#language.set(value);
      this.#saveLanguage(value);
    } catch {
      if (request === this.#request) this.#showLoadError();
    } finally {
      if (request === this.#request) this.#switching.set(false);
    }
  }

  /** Не включает неиспользуемые scope кешируемых инжекторов маршрутов. */
  #activeScopes() {
    return new Set(this.#scopes.keys());
  }

  /** Использует уже рабочий общий словарь для сообщения об ошибке импорта. */
  #showLoadError() {
    const scope = this.#scopes.keys().next().value;
    if (!scope) return;
    this.#toast.show(ErrorToastComponent, {
      message: translate(
        'common.i18n.loadError',
        scope.dictionary(),
        this.language(),
      ),
    });
  }

  #saveLanguage(language: AppLanguage) {
    try {
      this.#document.defaultView?.localStorage.setItem(
        BROWSER_STORAGE_KEYS.local.language,
        language,
      );
    } catch {
      // Запрет хранилища браузером не препятствует переключению интерфейса.
    }
  }

  /** Восстанавливает только поддерживаемое значение из браузерного хранилища. */
  #readLanguage(): AppLanguage {
    try {
      const value = this.#document.defaultView?.localStorage.getItem(
        BROWSER_STORAGE_KEYS.local.language,
      );

      return isAppLanguage(value) ? value : DEFAULT_LANGUAGE;
    } catch {
      return DEFAULT_LANGUAGE;
    }
  }
}
