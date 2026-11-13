import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  OnDestroy,
  OnInit,
  inject,
  input,
  output,
} from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { A11yModule } from '@angular/cdk/a11y';
import {
  BaseModalComponent,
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

/** Форма генерации на общей оболочке модалки. Черновик не изменяет открытую карту. */
@Component({
  selector: 'wm-world-generation-modal',
  standalone: true,
  imports: [
    BaseModalComponent,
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
  apply() {
    if (!this.form.valid()) {
      this.form.settingsForm.markAllAsTouched();
      return;
    }
    this.closed.emit(structuredClone(this.form.config()));
    this.#modal.close(this);
  }

  @HostListener('keydown.escape', ['$event'])
  cancel(event?: Event) {
    event?.stopPropagation();
    this.#modal.close(this);
  }

  ngOnDestroy() {
    this.dialogState().detach(this.form);
    this.closed.emit(undefined);
  }
}
