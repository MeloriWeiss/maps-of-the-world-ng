import type { OutputRef } from '@angular/core';

/** Контракт компонента модального окна, сообщающего результат закрытия. */
export interface ModalClose {
  closed: OutputRef<unknown>;
}

/** Именованные входы динамически создаваемого модального компонента. */
export type ModalInputs = Record<string, unknown>;
