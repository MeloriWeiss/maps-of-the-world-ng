import { Injectable } from '@angular/core';
import type { AppLanguage, TranslationLoaders } from '@wm/shared/i18n';

/** Кеширует загрузку пары scope + язык и удаляет неудачные запросы для повторной попытки. */
@Injectable({ providedIn: 'root' })
export class TranslationLoaderService {
  readonly #cache = new WeakMap<
    TranslationLoaders,
    Map<AppLanguage, Promise<Readonly<Record<string, string>>>>
  >();

  /** Возвращает общий Promise без повторного запуска уже начатого или успешного импорта. */
  load(loaders: TranslationLoaders, language: AppLanguage) {
    const cache =
      this.#cache.get(loaders) ??
      new Map<AppLanguage, Promise<Readonly<Record<string, string>>>>();
    this.#cache.set(loaders, cache);

    const existing = cache.get(language);
    if (existing) return existing;

    const request = Promise.resolve().then(() => loaders[language]());
    cache.set(language, request);
    void request.catch(() => cache.delete(language));

    return request;
  }
}
