import { DOCUMENT } from '@angular/common';
import {
  computed,
  DestroyRef,
  inject,
  Injectable,
  signal,
} from '@angular/core';
import { DEFAULT_LANGUAGE, isAppLanguage } from '@wm/shared/i18n';
import type { AppLanguage } from '@wm/shared/i18n';
import { BROWSER_STORAGE_KEYS } from '@wm/web/data-access/shared';
import {
  USER_PREFERENCE_MEDIA,
  USER_PREFERENCE_THEMES,
} from './consts/user-preferences.config';
import type { ThemeId } from './interfaces/theme-id';

/**
 * Единственный владелец локальных предпочтений интерфейса.
 *
 * Предоставляет домены с readonly signals и явными командами изменения.
 * Проверяет сохранённые значения и работает в памяти при запрете localStorage.
 * При отсутствии matchMedia использует светлую тему и не уменьшает движение.
 * Не применяет тему к DOM, не загружает переводы и не запускает HTTP-запросы.
 */
@Injectable({ providedIn: 'root' })
export class UserPreferencesService {
  readonly #window = inject(DOCUMENT).defaultView;
  readonly #keys = BROWSER_STORAGE_KEYS.local.preferences;
  readonly #theme = signal<ThemeId>(this.#readTheme());
  readonly #language = signal<AppLanguage>(this.#readLanguage());
  readonly #motionPreference = signal<boolean | null>(this.#readMotion());
  readonly #motionMedia = this.#window?.matchMedia?.(
    USER_PREFERENCE_MEDIA.reducedMotion,
  );
  readonly #systemReducedMotion = signal(this.#motionMedia?.matches ?? false);

  /** Тема оформления; применение к документу выполняет ThemeService. */
  readonly appearance = {
    themes: USER_PREFERENCE_THEMES,
    theme: this.#theme.asReadonly(),
    setTheme: (value: string) => this.#setTheme(value),
  };

  /** Декоративное движение с системным значением до первого явного выбора. */
  readonly motion = {
    decorativeAnimationsDisabled: computed(
      () => this.#motionPreference() ?? this.#systemReducedMotion(),
    ),
    setDecorativeAnimationsDisabled: (value: boolean) => this.#setMotion(value),
  };

  /**
   * Сохранённый язык. Команду вызывает I18nService после подготовки словарей;
   * пользовательское переключение должно проходить через I18nService.setLanguage.
   */
  readonly localization = {
    language: this.#language.asReadonly(),
    setLanguage: (value: AppLanguage) => this.#setLanguage(value),
  };

  constructor() {
    const updateMotion = (event: MediaQueryListEvent) => {
      this.#systemReducedMotion.set(event.matches);
    };

    this.#motionMedia?.addEventListener('change', updateMotion);
    inject(DestroyRef).onDestroy(() => {
      this.#motionMedia?.removeEventListener('change', updateMotion);
    });
  }

  /** Игнорирует неизвестные темы, сохраняя рабочее оформление. */
  #setTheme(value: string) {
    const theme = USER_PREFERENCE_THEMES.find((item) => item.id === value);
    if (!theme) return;

    this.#theme.set(theme.id);
    this.#write(this.#keys.appearance.theme, theme.id);
  }

  /** Фиксирует явный выбор, который имеет приоритет над системной настройкой. */
  #setMotion(value: boolean) {
    this.#motionPreference.set(value);
    this.#write(this.#keys.motion.decorativeAnimationsDisabled, String(value));
  }

  /** Фиксирует язык только после успешного переключения механизма переводов. */
  #setLanguage(value: AppLanguage) {
    if (!isAppLanguage(value)) return;

    this.#language.set(value);
    this.#write(this.#keys.localization.language, value);
  }

  /** Восстанавливает поддерживаемую тему либо использует системную при старте. */
  #readTheme(): ThemeId {
    const saved = this.#read(this.#keys.appearance.theme);
    const theme = USER_PREFERENCE_THEMES.find((item) => item.id === saved);
    if (theme) return theme.id;

    return this.#window?.matchMedia?.(USER_PREFERENCE_MEDIA.darkTheme)?.matches
      ? 'dark'
      : 'light';
  }

  /** Некорректный или отсутствующий язык заменяется языком по умолчанию. */
  #readLanguage(): AppLanguage {
    const saved = this.#read(this.#keys.localization.language);
    return isAppLanguage(saved) ? saved : DEFAULT_LANGUAGE;
  }

  /** null означает отсутствие явного выбора и позволяет учитывать систему. */
  #readMotion(): boolean | null {
    const saved = this.#read(this.#keys.motion.decorativeAnimationsDisabled);
    if (saved === 'true') return true;
    if (saved === 'false') return false;
    return null;
  }

  /** Недоступное браузерное хранилище трактуется как отсутствие значения. */
  #read(key: string): string | null {
    try {
      return this.#window?.localStorage.getItem(key) ?? null;
    } catch {
      return null;
    }
  }

  /** Ошибка сохранения не отменяет уже применённый выбор в текущей вкладке. */
  #write(key: string, value: string) {
    try {
      this.#window?.localStorage.setItem(key, value);
    } catch {
      // Настройки продолжают работать в памяти.
    }
  }
}
