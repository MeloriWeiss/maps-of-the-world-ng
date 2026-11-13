import type { Theme } from '../interfaces/theme';
import { effect, Injectable, signal } from '@angular/core';
import { BROWSER_STORAGE_KEYS } from '@wm/web/data-access/shared';

/** Загружает, сохраняет и применяет выбранную тему оформления. */
@Injectable({
  providedIn: 'root',
})
export class ThemeService {
  readonly themes: Theme[] = [
    { id: 'light', title: 'Светлая' },
    { id: 'dark', title: 'Темная' },
    { id: 'steampunk', title: 'Стимпанк' },
    { id: 'neon-sunset', title: 'Неоновый вечер' },
  ];

  readonly currentTheme = signal<string>('light');

  constructor() {
    this.initializeTheme();

    effect(() => {
      const themeId = this.currentTheme();

      localStorage.setItem(BROWSER_STORAGE_KEYS.local.theme, themeId);

      document.documentElement.setAttribute('data-theme', themeId);
    });
  }

  setTheme(theme: string) {
    if (this.themes.some((t) => t.id === theme)) this.currentTheme.set(theme);
  }

  private initializeTheme() {
    const savedTheme = localStorage.getItem(BROWSER_STORAGE_KEYS.local.theme);

    if (savedTheme && this.themes.some((theme) => theme.id === savedTheme)) {
      this.setTheme(savedTheme);
      return;
    }

    const isSystemDark = window.matchMedia(
      '(prefers-color-scheme: dark)',
    ).matches;

    if (isSystemDark) this.setTheme('dark');
    else this.setTheme('light');
  }
}
