import { Injectable, signal } from '@angular/core';

/** Управляет режимом просмотра и редактирования Workshop. */
@Injectable()
export class WorkshopModeService {
  readonly isReadOnly = signal(false);
  /** Блокирует изменения сцены во время загрузки, генерации и сохранения. */
  readonly isBusy = signal(false);
}
