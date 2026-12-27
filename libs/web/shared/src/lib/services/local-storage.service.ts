import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';

/** Предоставляет доступ к строкам localStorage, когда браузер разрешает его. */
@Injectable({ providedIn: 'root' })
export class LocalStorageService {
  readonly #window = inject(DOCUMENT).defaultView;

  /** Возвращает null, если ключ отсутствует или хранилище недоступно. */
  read(key: string): string | null {
    try {
      return this.#window?.localStorage.getItem(key) ?? null;
    } catch {
      return null;
    }
  }

  /** Записывает строку, сохраняя возможность работать в памяти при отказе браузера. */
  write(key: string, value: string) {
    try {
      this.#window?.localStorage.setItem(key, value);
    } catch {
      // Состояние текущей вкладки остаётся доступным.
    }
  }
}
