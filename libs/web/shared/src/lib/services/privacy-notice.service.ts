import { afterNextRender, Injectable, signal } from '@angular/core';

/** Версия информационного уведомления; отметка не является согласием на обработку. */
const NOTICE_VERSION = '1';
const NOTICE_STORAGE_KEY = 'wm-privacy-notice-version';

/** Управляет показом уведомления и запоминает его закрытие на текущем устройстве. */
@Injectable({ providedIn: 'root' })
export class PrivacyNoticeService {
  readonly #visible = signal(false);
  readonly #initialized = signal(false);
  readonly visible = this.#visible.asReadonly();
  readonly initialized = this.#initialized.asReadonly();

  constructor() {
    afterNextRender(() => {
      try {
        this.#visible.set(
          localStorage.getItem(NOTICE_STORAGE_KEY) !== NOTICE_VERSION,
        );
      } catch {
        this.#visible.set(true);
      }
      this.#initialized.set(true);
    });
  }

  /** Повторно открывает информацию, в том числе после закрытия уведомления. */
  open() {
    this.#visible.set(true);
  }

  /** Закрывает плашку; при недоступном хранилище отметка действует до перезагрузки. */
  dismiss() {
    this.#visible.set(false);
    try {
      localStorage.setItem(NOTICE_STORAGE_KEY, NOTICE_VERSION);
    } catch {
      // Блокировка хранилища не должна мешать закрыть уведомление.
    }
  }
}
