import { TranslatePipe, I18nService, TranslationService } from '@wm/web/shared';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  DestroyRef,
} from '@angular/core';
import {
  WorkshopCanvasManagerService,
  WorkshopWorldGeneratorService,
  WorkshopMapPersistenceService,
  WorkshopModeService,
  WorkshopShapesService,
} from '../../../services';
import { RouterLink } from '@angular/router';
import {
  createTransientMessage,
  ConfirmationModalComponent,
  SearchableSelectComponent,
  SearchableSelectOption,
  SvgComponent,
  PopoverComponent,
  ModalService,
} from '@wm/web/common-ui';
import { firstValueFrom } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { WorldGenerationConfig } from '@wm/shared/workshop';
import { WorldGenerationModalComponent } from './world-generation-modal/world-generation-modal.component';
import { WorldGenerationDialogStateService } from '../../../world-generation/services/world-generation-dialog-state.service';

/** Заголовок Workshop с действиями карты и сохранения. */
@Component({
  host: { '[attr.lang]': 'uiLanguage()' },
  selector: 'wm-workshop-header',
  imports: [
    TranslatePipe,
    RouterLink,
    SearchableSelectComponent,
    SvgComponent,
    PopoverComponent,
  ],
  templateUrl: './workshop-header.component.html',
  styleUrl: './workshop-header.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkshopHeaderComponent {
  readonly translations = inject(TranslationService);
  readonly uiLanguage = inject(I18nService).language;
  #workshopCanvasManagerService = inject(WorkshopCanvasManagerService);
  readonly history = inject(WorkshopShapesService);
  readonly mode = inject(WorkshopModeService);
  #worldGenerator = inject(WorkshopWorldGeneratorService);
  #modal = inject(ModalService);
  #generationDialog = inject(WorldGenerationDialogStateService);
  #destroyRef = inject(DestroyRef);
  #destroyed = false;
  persistence = inject(WorkshopMapPersistenceService);

  constructor() {
    this.#destroyRef.onDestroy(() => {
      this.#destroyed = true;
    });
  }

  #generationMessage = createTransientMessage();
  generationStatus = this.#generationMessage.value;
  generating = signal(false);
  mapOptions = computed<readonly SearchableSelectOption<number>[]>(() =>
    this.persistence.maps().map((map) => ({
      value: map.id,
      label: map.name,
      description: map.isPublished
        ? this.translations.translate('workshop.published')
        : this.translations.translate('workshop.draft'),
    })),
  );

  async clearCanvas() {
    if (
      this.mode.isReadOnly() ||
      this.persistence.busy() ||
      this.#generationDialog.isOpen()
    )
      return;
    if (!this.persistence.hasContent()) return;
    this.persistence.busy.set(true);
    try {
      const confirmed = await firstValueFrom(
        this.#modal
          .show<boolean>(
            ConfirmationModalComponent,
            {
              title: 'Очистить карту?',
              subtitle:
                'Все объекты текущей карты будут удалены с холста. Серверная версия изменится только после сохранения.',
              agreeBtnText: 'Очистить',
              rejectBtnText: 'Отмена',
            },
            this.#destroyRef,
          )
          .pipe(takeUntilDestroyed(this.#destroyRef)),
        { defaultValue: false },
      );
      if (confirmed !== true || this.#destroyed) return;
      await this.#workshopCanvasManagerService.clearUserContent();
      this.persistence.generationConfig.set(null);
    } catch {
      if (!this.#destroyed)
        this.#generationMessage.show(
          'Не удалось очистить карту. Локальные данные не удалось удалить. Повторите действие.',
        );
    } finally {
      this.persistence.busy.set(false);
    }
  }

  undo() {
    if (
      this.mode.isReadOnly() ||
      this.persistence.busy() ||
      this.#generationDialog.isOpen() ||
      !this.history.canUndo()
    )
      return;
    this.history.undo();
    this.#workshopCanvasManagerService.requestRedraw();
  }

  redo() {
    if (
      this.mode.isReadOnly() ||
      this.persistence.busy() ||
      this.#generationDialog.isOpen() ||
      !this.history.canRedo()
    )
      return;
    this.history.redo();
    this.#workshopCanvasManagerService.requestRedraw();
  }

  /** Открывает общую модалку и применяет рецепт только после подтверждения формы. */
  async generateWorld() {
    if (
      this.mode.isReadOnly() ||
      this.persistence.busy() ||
      this.generating() ||
      this.#generationDialog.isOpen()
    )
      return;
    const mapId = this.persistence.mapId();
    const config = await firstValueFrom(
      this.#modal
        .show<WorldGenerationConfig>(WorldGenerationModalComponent, {
          initialConfig: this.persistence.generationConfig(),
          dialogState: this.#generationDialog,
          replacesContent: this.persistence.hasContent(),
        })
        .pipe(takeUntilDestroyed(this.#destroyRef)),
      { defaultValue: undefined },
    );
    if (
      !config ||
      this.#destroyed ||
      this.mode.isReadOnly() ||
      this.persistence.busy() ||
      this.persistence.mapId() !== mapId
    )
      return;
    this.generating.set(true);
    this.persistence.busy.set(true);
    this.#generationMessage.show('Подготовка мира…', 0);
    try {
      const result = await this.#worldGenerator.apply(
        this.#worldGenerator.preview(config),
      );
      this.persistence.generationConfig.set(config);
      this.#generationMessage.show(
        this.translations.translate('workshop.generation.result', {
          seed: result.seed,
          count: result.objects.toLocaleString(
            this.uiLanguage() === 'ru' ? 'ru-RU' : 'en-US',
          ),
        }),
      );
    } catch {
      this.#generationMessage.show(
        'Не удалось создать мир. Проверьте доступность выбранных текстур.',
      );
    } finally {
      this.generating.set(false);
      this.persistence.busy.set(false);
    }
  }

  saveMap() {
    void this.persistence.save();
  }

  saveCopy() {
    void this.persistence.saveCopy();
  }

  loadMap() {
    void this.persistence.load();
  }

  createMap() {
    this.persistence.newMap();
  }

  selectMap(mapId: number | null) {
    void this.persistence.selectMap(mapId);
  }

  updateMapName(event: Event) {
    const input = event.target;
    if (!(input instanceof HTMLInputElement)) return;
    this.persistence.mapName.set(input.value);
  }

  updateMapDescription(event: Event) {
    const textarea = event.target;
    if (!(textarea instanceof HTMLTextAreaElement)) return;
    this.persistence.mapDescription.set(textarea.value);
  }
}
