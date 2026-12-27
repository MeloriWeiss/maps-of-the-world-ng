import { DOCUMENT } from '@angular/common';
import {
  computed,
  DestroyRef,
  inject,
  Injectable,
  signal,
} from '@angular/core';
import { BROWSER_STORAGE_KEYS } from '@wm/web/data-access/shared';
import { USER_PREFERENCE_MEDIA } from '../preferences/consts/user-preferences.config';
import { LocalStorageService } from './local-storage.service';

const motionKey =
  BROWSER_STORAGE_KEYS.local.preferences.motion.decorativeAnimationsDisabled;

/** Управляет декоративными анимациями и учитывает системное предпочтение до явного выбора. */
@Injectable({ providedIn: 'root' })
export class DecorativeMotionService {
  readonly #storage = inject(LocalStorageService);
  readonly #window = inject(DOCUMENT).defaultView;
  readonly #preference = signal(this.#readPreference());
  readonly #media = this.#window?.matchMedia?.(
    USER_PREFERENCE_MEDIA.reducedMotion,
  );
  readonly #systemReducedMotion = signal(this.#media?.matches ?? false);

  readonly decorativeAnimationsDisabled = computed(
    () => this.#preference() ?? this.#systemReducedMotion(),
  );

  constructor() {
    const updateMotion = (event: MediaQueryListEvent) => {
      this.#systemReducedMotion.set(event.matches);
    };

    this.#media?.addEventListener('change', updateMotion);
    inject(DestroyRef).onDestroy(() => {
      this.#media?.removeEventListener('change', updateMotion);
    });
  }

  /** Сохраняет выбор пользователя с приоритетом над системной настройкой. */
  setDecorativeAnimationsDisabled(value: boolean) {
    this.#preference.set(value);
    this.#storage.write(motionKey, String(value));
  }

  /** Некорректное или отсутствующее значение оставляет настройку системе. */
  #readPreference(): boolean | null {
    const saved = this.#storage.read(motionKey);
    if (saved === 'true') return true;
    if (saved === 'false') return false;
    return null;
  }
}
