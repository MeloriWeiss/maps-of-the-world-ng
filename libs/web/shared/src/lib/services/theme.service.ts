import { DOCUMENT } from '@angular/common';
import { effect, inject, Injectable, signal } from '@angular/core';
import { BROWSER_STORAGE_KEYS } from '@wm/web/data-access/shared';
import {
  USER_PREFERENCE_MEDIA,
  USER_PREFERENCE_THEMES,
} from '../preferences/consts/user-preferences.config';
import type { ThemeId } from '../preferences/interfaces/theme-id';
import { LocalStorageService } from './local-storage.service';

const themeKey = BROWSER_STORAGE_KEYS.local.preferences.appearance.theme;

/** Восстанавливает, сохраняет и применяет тему оформления. */
@Injectable({
  providedIn: 'root',
})
export class ThemeService {
  readonly #document = inject(DOCUMENT);
  readonly #storage = inject(LocalStorageService);
  readonly #theme = signal<ThemeId>(this.#readTheme());
  readonly themes = USER_PREFERENCE_THEMES;
  readonly currentTheme = this.#theme.asReadonly();

  constructor() {
    // Сохраняет прежнее поведение: начальная системная тема запоминается.
    this.#storage.write(themeKey, this.currentTheme());

    effect(() => {
      this.#document.documentElement.setAttribute(
        'data-theme',
        this.currentTheme(),
      );
    });
  }

  /** Применяет поддерживаемую тему и сохраняет выбор. */
  setTheme(value: string) {
    const theme = this.themes.find(({ id }) => id === value);
    if (!theme) return;

    this.#theme.set(theme.id);
    this.#storage.write(themeKey, theme.id);
  }

  /** При отсутствии сохранённой темы учитывает настройки системы. */
  #readTheme(): ThemeId {
    const saved = this.#storage.read(themeKey);
    const theme = USER_PREFERENCE_THEMES.find(({ id }) => id === saved);
    if (theme) return theme.id;

    const prefersDark = this.#document.defaultView?.matchMedia?.(
      USER_PREFERENCE_MEDIA.darkTheme,
    )?.matches;
    return prefersDark ? 'dark' : 'light';
  }
}
