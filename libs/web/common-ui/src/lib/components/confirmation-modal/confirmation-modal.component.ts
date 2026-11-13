import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  OnDestroy,
  output,
  HostListener,
} from '@angular/core';
import { A11yModule } from '@angular/cdk/a11y';
import { ModalService } from '../base-modal/modal.service';
import { BaseModalComponent } from '../base-modal/base-modal.component';
import type { ModalClose } from '../base-modal/modal.types';

/** Запрашивает подтверждение перед выполнением действия. */
@Component({
  selector: 'wm-confirmation-modal',
  imports: [BaseModalComponent, A11yModule],
  templateUrl: './confirmation-modal.component.html',
  styleUrl: './confirmation-modal.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfirmationModalComponent implements ModalClose, OnDestroy {
  #modalService = inject(ModalService);

  title = input('Уверены, что хотите удалить?');
  subtitle = input('');
  agreeBtnText = input('Удалить');
  rejectBtnText = input('Отмена');

  closed = output<boolean>();

  confirm(result: boolean) {
    this.closed.emit(result);
    this.#modalService.close(this);
  }

  /** Escape отменяет подтверждение и не передаётся расположенной ниже форме. */
  @HostListener('keydown.escape', ['$event'])
  cancel(event: KeyboardEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.confirm(false);
  }

  ngOnDestroy() {
    this.closed.emit(false);
  }
}
