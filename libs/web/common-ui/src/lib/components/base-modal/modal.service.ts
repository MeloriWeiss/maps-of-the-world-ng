import {
  ComponentRef,
  DestroyRef,
  Injectable,
  Type,
  ViewContainerRef,
} from '@angular/core';
import { outputToObservable } from '@angular/core/rxjs-interop';
import { Observable, of } from 'rxjs';
import type { ModalInputs, ModalClose } from './modal.types';

/** Открывает модальные окна и возвращает результат взаимодействия с ними. */
@Injectable({
  providedIn: 'root',
})
export class ModalService {
  #container?: ViewContainerRef;
  #components = new Map<ModalClose, ComponentRef<ModalClose>>();

  registerContainer(vcr: ViewContainerRef) {
    this.#container = vcr;
  }

  /** Открывает окно; при переданном owner закрывает его вместе с владельцем. */
  show<T, R extends ModalInputs = ModalInputs>(
    modalComponent: Type<ModalClose>,
    inputs?: R,
    owner?: DestroyRef,
  ): Observable<T | undefined> {
    if (!this.#container) return of(undefined);

    const componentRef = this.#container.createComponent(modalComponent);
    const instance = componentRef.instance;
    this.#components.set(instance, componentRef);
    componentRef.onDestroy(() => this.#components.delete(instance));
    if (owner) {
      const unregister = owner.onDestroy(() => this.close(instance));
      componentRef.onDestroy(unregister);
    }

    if (inputs) {
      Object.entries(inputs).forEach(([name, value]) => {
        componentRef.setInput(name, value);
      });
    }

    // Инициализируем содержимое после установки inputs: OnPush-окно должно
    // показать начальное состояние, не ожидая следующего события ввода.
    componentRef.changeDetectorRef.detectChanges();

    return outputToObservable(instance.closed) as Observable<T | undefined>;
  }

  /** Закрывает указанное окно либо верхнее; позволяет уничтожать окно владельца под подтверждением. */
  close(modal?: ModalClose) {
    const container = this.#container;
    const containerLength = container?.length;

    if (!container || !containerLength) return;

    if (modal) {
      const component = this.#components.get(modal);
      if (!component) return;
      const index = container.indexOf(component.hostView);
      if (index >= 0) container.remove(index);
      return;
    }

    container.remove(containerLength - 1);
  }
}
