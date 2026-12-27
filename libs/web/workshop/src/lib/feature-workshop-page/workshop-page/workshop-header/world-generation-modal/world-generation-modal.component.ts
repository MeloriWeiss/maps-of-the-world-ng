import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  OnDestroy,
  OnInit,
  inject,
  input,
  output,
  signal,
  DestroyRef,
} from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { A11yModule } from '@angular/cdk/a11y';
import {
  BaseModalComponent,
  ConfirmationModalComponent,
  EmptyStateComponent,
  InputComponent,
  ModalService,
  SearchableSelectComponent,
  UnsavedChangesDirective,
} from '@wm/web/common-ui';
import {
  WorldGenerationConfig,
  worldGenerationLimits,
} from '@wm/shared/workshop';
import { WorkshopTexturesService } from '../../../../services/workshop-textures.service';
import { WorldGenerationFormService } from '../../../../world-generation/services/world-generation-form.service';
import { WorldGenerationDialogStateService } from '../../../../world-generation/services/world-generation-dialog-state.service';
import { firstValueFrom } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

/** Форма генерации на общей оболочке модалки. Черновик не изменяет открытую карту. */
@Component({
  selector: 'wm-world-generation-modal',
  standalone: true,
  imports: [
    BaseModalComponent,
    EmptyStateComponent,
    InputComponent,
    SearchableSelectComponent,
    ReactiveFormsModule,
    RouterLink,
    A11yModule,
    UnsavedChangesDirective,
  ],
  providers: [WorldGenerationFormService, WorkshopTexturesService],
  templateUrl: './world-generation-modal.component.html',
  styleUrl: './world-generation-modal.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorldGenerationModalComponent implements OnInit, OnDestroy {
  readonly form = inject(WorldGenerationFormService);
  readonly limits = worldGenerationLimits;
  #modal = inject(ModalService);
  readonly #destroyRef = inject(DestroyRef);
  #destroyed = false;
  readonly replacesContent = input(false);
  readonly confirming = signal(false);
  readonly initialConfig = input<WorldGenerationConfig | null>(null);
  readonly dialogState = input.required<WorldGenerationDialogStateService>();
  readonly closed = output<WorldGenerationConfig | undefined>();

  /** Горячие клавиши редактора не должны менять сцену при работе с формой. */
  @HostListener('keydown', ['$event'])
  stopEditorShortcuts(event: KeyboardEvent) {
    event.stopPropagation();
  }

  ngOnInit() {
    this.form.initialize(this.initialConfig());
    this.dialogState().attach(this.form, () => this.#modal.close(this));
  }

  /** Возвращает проверенный рецепт; применение к сцене выполняет сервис редактора. */
  async apply() {
    if (this.confirming() || this.form.restoringTextures()) return;
    if (!this.form.valid()) {
      this.form.settingsForm.markAllAsTouched();
      return;
    }
    const config = structuredClone(this.form.config());
    if (this.replacesContent()) {
      this.confirming.set(true);
      try {
        const confirmed = await firstValueFrom(
          this.#modal
            .show<boolean>(
              ConfirmationModalComponent,
              {
                title: 'Заменить текущую карту новой генерацией?',
                subtitle:
                  'Все текущие объекты будут удалены, включая предыдущую генерацию и ручные правки. При ошибке подготовки прежняя карта останется на холсте. Серверная версия изменится только после сохранения.',
                agreeBtnText: 'Заменить и сгенерировать',
                rejectBtnText: 'Вернуться к настройкам',
              },
              this.#destroyRef,
            )
            .pipe(takeUntilDestroyed(this.#destroyRef)),
          { defaultValue: false },
        );
        if (confirmed !== true || this.#destroyed) return;
      } finally {
        this.confirming.set(false);
      }
    }
    this.form.rememberTextures(config.textures);
    this.closed.emit(config);
    this.#modal.close(this);
  }

  @HostListener('keydown.escape', ['$event'])
  cancel(event?: Event) {
    event?.stopPropagation();
    if (this.confirming()) return;
    this.#modal.close(this);
  }

  ngOnDestroy() {
    this.#destroyed = true;
    this.dialogState().detach(this.form);
    this.closed.emit(undefined);
  }
}
