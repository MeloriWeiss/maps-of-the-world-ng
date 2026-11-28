import {
  ChangeDetectionStrategy,
  Component,
  forwardRef,
  input,
  signal,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';

/**
 * Флажок с подписью и поддержкой Angular-форм через ControlValueAccessor.
 * Значение, состояние доступности и ошибки принадлежат внешней форме.
 */
@Component({
  selector: 'wm-labeled-checkbox',
  standalone: true,
  imports: [],
  templateUrl: './labeled-checkbox.component.html',
  styleUrl: './labeled-checkbox.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => LabeledCheckboxComponent),
      multi: true,
    },
  ],
})
export class LabeledCheckboxComponent implements ControlValueAccessor {
  label = input.required<string>();
  readonly describedBy = input<string>();
  readonly invalid = input(false);
  readonly required = input(false);
  protected readonly checked = signal(false);
  protected readonly disabled = signal(false);

  #onChange: (checked: boolean) => void = () => {};
  #onTouched: () => void = () => {};

  /** Синхронизирует состояние флажка со значением формы, не порождая событие изменения. */
  writeValue(value: unknown) {
    this.checked.set(value === true);
  }

  registerOnChange(callback: (checked: boolean) => void) {
    this.#onChange = callback;
  }

  registerOnTouched(callback: () => void) {
    this.#onTouched = callback;
  }

  setDisabledState(disabled: boolean) {
    this.disabled.set(disabled);
  }

  protected change(checked: boolean) {
    this.checked.set(checked);
    this.#onChange(checked);
  }

  protected touch() {
    this.#onTouched();
  }
}
