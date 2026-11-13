import { TranslatePipe, I18nService } from '@wm/web/shared';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { WorkshopCanvasComponent } from './workshop-canvas/workshop-canvas.component';
import { WorkshopCanvasManagerService } from '../../../services';
import { WorkshopPanningService } from '../../../services';
import { ToggleComponent } from '@wm/web/common-ui';

/** Рабочая область страницы, объединяющая холст и боковые панели. */
@Component({
  host: { '[attr.lang]': 'uiLanguage()' },
  selector: 'wm-workshop-workspace',
  imports: [
    TranslatePipe,
    FormsModule,
    WorkshopCanvasComponent,
    ToggleComponent,
  ],
  templateUrl: './workshop-workspace.component.html',
  styleUrl: './workshop-workspace.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkshopWorkspaceComponent {
  readonly uiLanguage = inject(I18nService).language;
  #canvasManager = inject(WorkshopCanvasManagerService);
  #panningService = inject(WorkshopPanningService);

  showGrid = this.#canvasManager.showGrid;
  zoomPercent = this.#panningService.zoomPercent;
  zoomSliderPosition = this.#panningService.zoomSliderPosition;

  updateZoomSlider(value: number) {
    this.#panningService.setZoomSliderPosition(Number(value));
  }

  fitWorld() {
    this.#panningService.fitWorld();
  }

  toggleGrid(showGrid: boolean) {
    this.showGrid.set(showGrid);
    this.#canvasManager.requestRedraw();
  }
}
