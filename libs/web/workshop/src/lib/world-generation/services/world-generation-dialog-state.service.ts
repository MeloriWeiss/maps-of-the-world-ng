import {
  computed,
  DestroyRef,
  inject,
  Injectable,
  signal,
} from '@angular/core';
import type { HasChanges } from '@wm/web/shared';

/**
 * Связывает форму глобальной модалки со страницей Workshop, которой она принадлежит.
 * Страница получает готовый признак изменений. При её уничтожении окно закрывается,
 * даже если сама модалка была создана в общем ModalHost вне дерева страницы.
 */
@Injectable()
export class WorldGenerationDialogStateService implements HasChanges {
  #source = signal<HasChanges | null>(null);
  #close: (() => void) | null = null;

  readonly isOpen = computed(() => this.#source() !== null);
  /** Читает актуальный dirty формы при запросе, не кешируя несигнальное свойство. */
  hasChanges() {
    return this.#source()?.hasChanges() ?? false;
  }

  constructor() {
    inject(DestroyRef).onDestroy(() => this.#close?.());
  }

  /** Регистрирует владельца данных формы и закрытие именно его окна. */
  attach(source: HasChanges, close: () => void) {
    this.#source.set(source);
    this.#close = close;
  }

  /** Завершает сеанс только для текущей формы, не затрагивая новое окно. */
  detach(source: HasChanges) {
    if (this.#source() !== source) return;
    this.#source.set(null);
    this.#close = null;
  }
}
