import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  effect,
  forwardRef,
  inject,
  Injector,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';

/**
 * Многострочное поле Angular Forms, подбирающее высоту по содержимому.
 * Минимальная высота задаётся rows; учитываются переносы, изменение ширины
 * и программная установка значения без обратного события изменения формы.
 */
@Component({
  selector: 'wm-textarea',
  standalone: true,
  templateUrl: './textarea.component.html',
  styleUrl: './textarea.component.scss',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      multi: true,
      useExisting: forwardRef(() => TextareaComponent),
    },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TextareaComponent implements ControlValueAccessor {
  readonly fieldId = input.required<string>();
  readonly placeholder = input('');
  readonly rows = input(4);
  readonly maxLength = input<number | null>(null);
  readonly readOnly = input(false);
  readonly value = signal('');
  readonly disabled = signal(false);
  readonly field = viewChild.required<ElementRef<HTMLTextAreaElement>>('field');
  readonly #destroyRef = inject(DestroyRef);
  readonly #injector = inject(Injector);
  #previousValue: string | undefined;
  #previousWidth = 0;
  #previousRows = 0;
  #onChange: (value: string) => void = () => undefined;
  #onTouched: () => void = () => undefined;

  constructor() {
    // Измеряем после обновления DOM только при изменении значения или rows.
    effect((onCleanup) => {
      this.value();
      this.rows();

      const renderRef = afterNextRender(() => this.#resize(), {
        injector: this.#injector,
      });
      onCleanup(() => renderRef.destroy());
    });
    afterNextRender(() => {
      const observer = new ResizeObserver(() => this.#resize());
      observer.observe(this.field().nativeElement);
      this.#destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  writeValue(value: string | null) {
    this.value.set(value ?? '');
  }

  registerOnChange(fn: (value: string) => void) {
    this.#onChange = fn;
  }

  registerOnTouched(fn: () => void) {
    this.#onTouched = fn;
  }

  setDisabledState(disabled: boolean) {
    this.disabled.set(disabled);
  }

  /** Передаёт пользовательский ввод форме; программная запись сюда не попадает. */
  updateValue(value: string) {
    this.value.set(value);
    this.#onChange(value);
    this.#resize();
  }

  markTouched() {
    this.#onTouched();
  }

  #resize() {
    const field = this.field().nativeElement;
    const width = field.clientWidth;
    const rows = this.rows();
    if (!width) return;
    if (
      field.value === this.#previousValue &&
      width === this.#previousWidth &&
      rows === this.#previousRows
    )
      return;

    this.#previousValue = field.value;
    this.#previousWidth = width;
    this.#previousRows = rows;

    // Возвращаем высоту от rows, чтобы поле могло сжиматься после удаления текста.
    field.style.height = 'auto';
    const styles = getComputedStyle(field);
    const border =
      parseFloat(styles.borderTopWidth) + parseFloat(styles.borderBottomWidth);
    field.style.height = `${field.scrollHeight + border}px`;
  }
}
