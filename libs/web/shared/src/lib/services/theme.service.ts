import { DOCUMENT } from '@angular/common';
import { effect, inject, Injectable } from '@angular/core';
import { UserPreferencesService } from '../preferences/user-preferences.service';

/** Применяет тему к документу; хранением управляет UserPreferencesService. */
@Injectable({
  providedIn: 'root',
})
export class ThemeService {
  readonly #document = inject(DOCUMENT);
  readonly #appearance = inject(UserPreferencesService).appearance;
  readonly themes = this.#appearance.themes;
  readonly currentTheme = this.#appearance.theme;

  constructor() {
    // Сохраняет прежнее поведение: начальная системная тема запоминается.
    this.#appearance.setTheme(this.currentTheme());

    effect(() => {
      this.#document.documentElement.setAttribute(
        'data-theme',
        this.currentTheme(),
      );
    });
  }

  /** Передаёт выбор владельцу предпочтений; неизвестные темы игнорируются. */
  setTheme(theme: string) {
    this.#appearance.setTheme(theme);
  }
}
