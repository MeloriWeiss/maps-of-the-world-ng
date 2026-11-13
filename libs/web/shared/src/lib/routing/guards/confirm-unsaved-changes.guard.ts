import { inject } from '@angular/core';
import type { CanDeactivateFn } from '@angular/router';
import { ConfirmationModalComponent, ModalService } from '@wm/web/common-ui';
import { defaultIfEmpty, map, take } from 'rxjs';
import type { HasChanges } from '../interfaces/has-changes';

/**
 * Проверяет только результат контракта компонента, не читая форму или store.
 * Подтверждает уход через общую модалку; закрытие окна считается отменой перехода.
 */
export const confirmUnsavedChanges: CanDeactivateFn<HasChanges> = (
  component,
) => {
  if (!component.hasChanges()) return true;

  return inject(ModalService)
    .show<boolean>(ConfirmationModalComponent, {
      title: 'Уйти без сохранения?',
      subtitle: 'Несохранённые данные формы будут удалены. Продолжить переход?',
      agreeBtnText: 'Перейти',
      rejectBtnText: 'Остаться',
    })
    .pipe(
      take(1),
      map((confirmed) => confirmed === true),
      defaultIfEmpty(false),
    );
};
