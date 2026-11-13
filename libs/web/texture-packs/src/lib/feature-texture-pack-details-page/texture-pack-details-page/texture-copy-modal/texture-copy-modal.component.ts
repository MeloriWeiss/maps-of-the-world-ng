import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  HostListener,
  inject,
  input,
  OnDestroy,
  OnInit,
  output,
} from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { A11yModule } from '@angular/cdk/a11y';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  BaseModalComponent,
  InputComponent,
  ModalService,
  SearchableSelectComponent,
} from '@wm/web/common-ui';
import { TextureCopyStore } from '@wm/web/data-access/texture-packs';

/** Выбирает личный набор для независимой записи общего файла. */
@Component({
  selector: 'wm-texture-copy-modal',
  standalone: true,
  imports: [
    BaseModalComponent,
    InputComponent,
    SearchableSelectComponent,
    ReactiveFormsModule,
    A11yModule,
  ],
  providers: [TextureCopyStore],
  templateUrl: './texture-copy-modal.component.html',
  styleUrl: './texture-copy-modal.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TextureCopyModalComponent implements OnInit, OnDestroy {
  readonly store = inject(TextureCopyStore);
  #modal = inject(ModalService);
  #destroyRef = inject(DestroyRef);
  readonly sourceTextureId = input('');
  readonly sourcePackId = input('');
  readonly textureName = input.required<string>();
  /** Число добавленных текстур; undefined означает закрытие без сохранения. */
  readonly closed = output<number | undefined>();

  ngOnInit() {
    this.store.load(this.sourcePackId() ? this.textureName() : undefined);
  }

  save() {
    if (this.store.busy() || this.store.loading()) return;
    if (this.store.creatingNew() && this.store.newPackName.invalid) {
      this.store.newPackName.markAsTouched();
      return;
    }
    this.store
      .save(this.sourceTextureId(), this.sourcePackId())
      .pipe(takeUntilDestroyed(this.#destroyRef))
      .subscribe({
        next: (added) => {
          this.closed.emit(added);
          this.#modal.close(this);
        },
        error: () => undefined,
      });
  }

  @HostListener('keydown.escape', ['$event'])
  cancel(event?: Event) {
    event?.stopPropagation();
    if (!this.store.busy()) this.#modal.close(this);
  }

  ngOnDestroy() {
    this.closed.emit(undefined);
  }
}
