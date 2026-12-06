import {
  TranslationsDirective,
  TranslatePipe,
  I18nService,
  TranslationService,
} from '@wm/web/shared';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  inject,
  viewChild,
} from '@angular/core';
import { WorkshopChunksService } from '../../services/workshop-chunks.service';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import {
  WorkshopToolsService,
  WorkshopCoordsService,
  WorkshopDrawService,
  WorkshopSettingsService,
  WorkshopSceneGraphService,
  WorkshopCanvasManagerService,
  WorkshopCanvasService,
  WorkshopQuadtreeService,
  WorkshopShapesService,
  WorkshopCanvasSizeService,
  WorkshopPanningService,
  WorkshopCanvasSetupFacade,
  WorkshopWorldGeneratorService,
  WorkshopMapPersistenceService,
  WorkshopTexturesService,
  WorkshopModeService,
} from '../../services';
import { WorkshopSceneGraphStorageService } from '../../services';
import { WorkshopWorkspaceComponent } from './workshop-workspace/workshop-workspace.component';
import { WorkshopLeftSidebarComponent } from './workshop-left-sidebar/workshop-left-sidebar.component';
import { WorkshopRightSidebarComponent } from './workshop-right-sidebar/workshop-right-sidebar.component';
import { WorkshopHeaderComponent } from './workshop-header/workshop-header.component';
import type { HasChanges } from '@wm/web/shared';
import { WorldGenerationDialogStateService } from '../../world-generation/services/world-generation-dialog-state.service';

/** Корневая страница редактора: соединяет холст, панели и состояние карты. */
@Component({
  host: { '[attr.lang]': 'uiLanguage()' },
  selector: 'wm-workshop-page',
  imports: [
    TranslationsDirective,
    TranslatePipe,
    FormsModule,
    ReactiveFormsModule,
    WorkshopLeftSidebarComponent,
    WorkshopRightSidebarComponent,
    WorkshopWorkspaceComponent,
    WorkshopRightSidebarComponent,
    WorkshopHeaderComponent,
  ],
  templateUrl: './workshop-page.component.html',
  styleUrl: './workshop-page.component.scss',
  providers: [
    WorkshopChunksService,
    WorkshopDrawService,
    WorkshopSettingsService,
    WorkshopCoordsService,
    WorkshopToolsService,
    WorkshopSceneGraphService,
    WorkshopSceneGraphStorageService,
    WorkshopCanvasManagerService,
    WorkshopCanvasService,
    WorkshopQuadtreeService,
    WorkshopShapesService,
    WorkshopCanvasSizeService,
    WorkshopPanningService,
    WorkshopCanvasSetupFacade,
    WorkshopWorldGeneratorService,
    WorkshopMapPersistenceService,
    WorkshopTexturesService,
    WorkshopModeService,
    WorldGenerationDialogStateService,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkshopPageComponent implements AfterViewInit, HasChanges {
  readonly uiLanguage = inject(I18nService).language;
  readonly translationError = inject(TranslationService).error;
  #canvasSizeService = inject(WorkshopCanvasSizeService);
  #panningService = inject(WorkshopPanningService);
  #canvasManagerService = inject(WorkshopCanvasManagerService);
  #canvasSetupFacade = inject(WorkshopCanvasSetupFacade);
  #mapPersistence = inject(WorkshopMapPersistenceService);
  #generationDialog = inject(WorldGenerationDialogStateService);

  /** Готовый признак изменений формы генерации; детали состояния guard не получает. */
  hasChanges() {
    return (
      this.#generationDialog.hasChanges() ||
      this.#mapPersistence.hasUnsavedChanges()
    );
  }

  isReady = this.#canvasSetupFacade.isReady;
  loadingMessage = this.#canvasSetupFacade.loadingMessage;
  isReadOnly = this.#mapPersistence.isReadOnly;
  saving = this.#mapPersistence.saving;
  busy = this.#mapPersistence.busy;

  @HostListener('window:beforeunload', ['$event'])
  warnBeforeLeaving(event: BeforeUnloadEvent) {
    if (!this.#mapPersistence.hasPendingLocalWrites()) return;
    event.preventDefault();
    event.returnValue = '';
  }

  header = viewChild.required(WorkshopHeaderComponent, { read: ElementRef });
  leftSidebar = viewChild.required(WorkshopLeftSidebarComponent, {
    read: ElementRef,
  });
  rightSidebar = viewChild.required(WorkshopRightSidebarComponent, {
    read: ElementRef,
  });

  async ngAfterViewInit() {
    await this.#canvasSetupFacade.waitUntilCanvasSetup();

    this.#canvasSizeService.headerHeight = (
      this.header().nativeElement as HTMLElement
    ).getBoundingClientRect().height;

    this.#canvasSizeService.leftSidebarWidth = (
      this.leftSidebar().nativeElement as HTMLElement
    ).getBoundingClientRect().width;

    this.#canvasSizeService.rightSidebarWidth = (
      this.rightSidebar().nativeElement as HTMLElement
    ).getBoundingClientRect().width;

    this.#canvasSizeService.resizeCanvas();
    await this.#canvasSetupFacade.waitUntilMapReady();
    await this.#mapPersistence.initializeFromRoute();

    await this.#renderInitialFrame();
    this.#canvasSetupFacade.finishInitialization();
  }

  #renderInitialFrame(): Promise<void> {
    return new Promise((resolve) => {
      requestAnimationFrame(() => {
        this.#panningService.fitContent();
        this.#canvasManagerService.redraw();

        requestAnimationFrame(() => resolve());
      });
    });
  }
}
