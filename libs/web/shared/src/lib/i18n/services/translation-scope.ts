import { computed, signal } from '@angular/core';
import type { Signal } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { DEFAULT_LANGUAGE } from '@wm/shared/i18n';
import type {
  AppLanguage,
  LoadedTranslationDictionary,
  TranslationLoaders,
} from '@wm/shared/i18n';
import { mergeTranslationDictionaries } from '../utils/merge-translation-dictionaries';
import { TranslationLoaderService } from './translation-loader.service';

/** Владеет загруженными словарями scope и реактивно наследует родительские переводы. */
export class TranslationScope {
  readonly #language: Signal<AppLanguage>;
  readonly #loader: TranslationLoaderService;
  readonly #loaded = signal<LoadedTranslationDictionary>({});
  readonly #pending = signal(0);
  readonly #error = signal(false);
  readonly #preparations = new Map<AppLanguage, Promise<void>>();
  readonly loading = computed(() => this.#pending() > 0);
  readonly error = this.#error.asReadonly();
  readonly dictionary: Signal<LoadedTranslationDictionary> = computed(() =>
    mergeTranslationDictionaries(
      this.parent?.dictionary() ?? null,
      this.#loaded(),
    ),
  );
  readonly changes$ = toObservable(this.dictionary);
  readonly ready: Signal<boolean> = computed(() =>
    Boolean(
      this.#loaded()[this.#language()] &&
        this.#loaded()[DEFAULT_LANGUAGE] &&
        (!this.parent || this.parent.ready()),
    ),
  );

  constructor(
    readonly loaders: TranslationLoaders,
    readonly parent: TranslationScope | null,
    language: Signal<AppLanguage>,
    loader: TranslationLoaderService,
  ) {
    this.#language = language;
    this.#loader = loader;
  }

  /** Готовит выбранный язык и русский fallback до синхронного использования переводов. */
  prepare(language: AppLanguage): Promise<void> {
    const pending = this.#preparations.get(language);
    if (pending) return pending;

    if (this.#loaded()[language] && this.#loaded()[DEFAULT_LANGUAGE]) {
      return this.parent?.prepare(language) ?? Promise.resolve();
    }

    // Регистрируем Promise до начала загрузки, объединяя обращения всех потомков.
    const preparation = Promise.resolve()
      .then(() => this.#prepare(language))
      .finally(() => this.#preparations.delete(language));
    this.#preparations.set(language, preparation);
    return preparation;
  }

  /** Обновляет словарь один раз для общей подготовки scope и освобождает состояние при ошибке. */
  async #prepare(language: AppLanguage): Promise<void> {
    this.#pending.update((count) => count + 1);
    this.#error.set(false);

    try {
      const [fallback, selected] = await Promise.all([
        this.#loader.load(this.loaders, DEFAULT_LANGUAGE),
        this.#loader.load(this.loaders, language),
        this.parent?.prepare(language),
      ]);
      this.#loaded.update((loaded) => ({
        ...loaded,
        [DEFAULT_LANGUAGE]: fallback,
        [language]: selected,
      }));
    } catch (error: unknown) {
      this.#error.set(true);
      throw error;
    } finally {
      this.#pending.update((count) => count - 1);
    }
  }
}
