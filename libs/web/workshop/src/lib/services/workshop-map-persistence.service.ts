import { TranslationService } from '@wm/web/shared';
import { BROWSER_STORAGE_KEYS } from '@wm/web/data-access/shared';
import { WorkshopChunksService } from './workshop-chunks.service';
import { WorkshopShapesService } from './workshop-shapes.service';
import { HttpContext, HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { defaultIfEmpty, firstValueFrom, take } from 'rxjs';
import {
  createTransientMessage,
  ConfirmationModalComponent,
  ModalService,
  ErrorToastComponent,
  SuccessToastComponent,
  ToastService,
} from '@wm/web/common-ui';
import {
  CreateMap,
  MapsService,
  MapSummary,
  SaveMap,
} from '@wm/web/data-access/maps';
import { BYPASS_GLOBAL_ERROR } from '@wm/web/data-access/shared';
import { WorkshopCanvasManagerService } from './workshop-canvas-manager.service';
import { WorkshopSceneGraphStorageService } from './workshop-scene-graph-storage.service';
import { WorkshopPanningService } from './workshop-panning.service';
import { WorkshopCanvasSizeService } from './workshop-canvas-size.service';
import { WorkshopModeService } from './workshop-mode.service';
import { AuthService } from '@wm/web/data-access/auth';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  isWorldGenerationConfig,
  WorldGenerationConfig,
} from '@wm/shared/workshop';

/** Формирует ограниченное по длине сообщение для ошибки сохранения карты. */
function saveFailure(error: unknown, translations: TranslationService) {
  const response =
    error instanceof HttpErrorResponse
      ? (error.error as { message?: unknown } | null)
      : null;
  const details =
    response && typeof response.message === 'string'
      ? response.message
      : error instanceof Error
        ? error.message
        : '';
  return details
    ? translations.translate('workshop.status.saveErrorDetails', {
        details: details.slice(0, 180),
      })
    : translations.translate('workshop.status.saveError');
}

/** Загружает и сохраняет карту через API Workshop. */
@Injectable()
export class WorkshopMapPersistenceService {
  readonly #destroyRef = inject(DestroyRef);
  readonly #translations = inject(TranslationService);
  #chunks = inject(WorkshopChunksService);
  #shapes = inject(WorkshopShapesService);
  #mapsService = inject(MapsService);
  #storage = inject(WorkshopSceneGraphStorageService);
  #panning = inject(WorkshopPanningService);
  #canvasManager = inject(WorkshopCanvasManagerService);
  #canvasSize = inject(WorkshopCanvasSizeService);
  #mode = inject(WorkshopModeService);
  #route = inject(ActivatedRoute);
  #router = inject(Router);
  #authService = inject(AuthService);
  #toasts = inject(ToastService);
  readonly #modals = inject(ModalService);
  #confirmingReplacement = false;
  #confirmingCopy = false;
  #savedName = 'Новая карта';
  #savedDescription = '';
  #statusMessage = createTransientMessage();

  readonly maps = signal<MapSummary[]>([]);
  readonly mapId = signal<number | null>(this.#readMapId());
  readonly mapName = signal('Новая карта');
  readonly mapDescription = signal('');
  readonly generationConfig = signal<WorldGenerationConfig | null>(null);
  readonly isReadOnly = this.#mode.isReadOnly;
  readonly canSaveCopy = signal(false);
  readonly status = this.#statusMessage.value;
  readonly busy = this.#mode.isBusy;
  readonly saving = signal(false);
  readonly publishedMapId = signal<number | null>(null);
  readonly publishedMapLikesCount = signal(0);
  readonly isPublishedMapLiked = signal(false);
  readonly isUpdatingLike = signal(false);
  readonly isAuthorized = toSignal(this.#authService.isAuthorized$, {
    initialValue: this.#authService.isAuthorized$.value,
  });

  /** Восстанавливает выбранную карту и режим редактора из параметров маршрута. */
  async initializeFromRoute() {
    const mapsLoaded = await this.refreshMaps();

    const publicMapId = Number(
      this.#route.snapshot.queryParamMap.get('viewMapId'),
    );
    if (Number.isInteger(publicMapId) && publicMapId > 0) {
      await this.loadPublished(publicMapId);
      return;
    }

    if (this.#route.snapshot.queryParamMap.get('new') === 'true') {
      this.newMap();
      return;
    }

    const routeMapId = Number(this.#route.snapshot.queryParamMap.get('mapId'));
    if (Number.isInteger(routeMapId) && routeMapId > 0) {
      if (mapsLoaded && !this.maps().some((map) => map.id === routeMapId)) {
        this.newMap();
        return;
      }
      await this.load(routeMapId);
      return;
    }
    const rememberedMapId = this.mapId();
    if (rememberedMapId !== null) {
      if (
        mapsLoaded &&
        !this.maps().some((map) => map.id === rememberedMapId)
      ) {
        this.newMap();
        return;
      }
      await this.load(rememberedMapId);
      if (this.mapId() !== null) return;
    }
    this.#chunks.beginLocalDraft();
  }

  /** Загружает список карт пользователя для выбора в редакторе. */
  async refreshMaps() {
    try {
      this.maps.set(await firstValueFrom(this.#mapsService.listMine()));
      return true;
    } catch {
      this.maps.set([]);
      return false;
    }
  }

  /** Сохраняет метаданные; коммит сцены создаёт только при наличии изменений или новой карты. */
  async save() {
    if (this.isReadOnly() || this.busy()) return;

    this.#shapes.endOperation();
    this.busy.set(true);
    try {
      if (!(await this.#chunks.resolveDraftRecovery())) {
        if (!this.#chunks.requiresDraftRecovery()) {
          this.#shapes.resetHistory();
          this.#canvasManager.redraw();
        }
        return;
      }
    } catch (error) {
      this.#showError(saveFailure(error, this.#translations));
      return;
    } finally {
      this.busy.set(false);
    }

    const id = this.mapId();
    const saveScene =
      id === null ||
      !this.#chunks.hasSceneFor(id) ||
      this.#chunks.hasUnsavedChanges();
    this.busy.set(true);
    this.saving.set(saveScene);
    this.#statusMessage.show(
      this.#translations.translate('workshop.status.saving'),
      0,
    );

    const payload: SaveMap = {
      generationConfig: this.generationConfig() ?? undefined,
      name: this.mapName().trim() || 'Новая карта',
      description: this.mapDescription().trim(),
    };

    try {
      let map: MapSummary;

      if (id) {
        try {
          map = await firstValueFrom(
            this.#mapsService.update(id, payload, this.#silentErrors()),
          );
        } catch (error) {
          if (!(error instanceof HttpErrorResponse) || error.status !== 404) {
            throw error;
          }
          map = await firstValueFrom(this.#mapsService.create(payload));
        }
      } else {
        map = await firstValueFrom(this.#mapsService.create(payload));
      }

      this.#rememberMap(map);
      await this.#setRoute(map.id);
      if (saveScene || !this.#chunks.hasSceneFor(map.id)) {
        this.saving.set(true);
        const sceneMapId = this.#chunks.sceneMapId();
        const sourceMapId =
          sceneMapId !== null && sceneMapId !== map.id ? sceneMapId : undefined;
        await this.#chunks.save(map.id, sourceMapId);
      }
      const message = this.#translations.translate('workshop.status.saved', {
        name: map.name,
      });
      this.#statusMessage.show(message);
      this.#toasts.show(SuccessToastComponent, { message });
    } catch (error) {
      this.#showError(saveFailure(error, this.#translations));
    } finally {
      this.saving.set(false);
      this.busy.set(false);
    }
  }

  /** Создаёт личную копию открытой публичной карты и переключает редактор на неё. */
  async saveCopy() {
    const sourceId = this.publishedMapId();
    if (
      sourceId === null ||
      this.#confirmingCopy ||
      !this.isReadOnly() ||
      !this.canSaveCopy() ||
      this.busy()
    )
      return;

    this.#confirmingCopy = true;
    try {
      const confirmed = await firstValueFrom(
        this.#modals.show<boolean>(
          ConfirmationModalComponent,
          {
            title: this.#translations.translate('workshop.copyMapTitle'),
            subtitle: this.#translations.translate('workshop.copyMapWarning'),
            agreeBtnText: this.#translations.translate(
              'workshop.saveACopyToMyDrafts',
            ),
            rejectBtnText: this.#translations.translate(
              'workshop.copyMapCancel',
            ),
          },
          this.#destroyRef,
        ),
        { defaultValue: false },
      );
      if (
        !confirmed ||
        this.publishedMapId() !== sourceId ||
        !this.isReadOnly() ||
        this.busy()
      )
        return;
    } finally {
      this.#confirmingCopy = false;
    }

    this.#shapes.endOperation();

    this.busy.set(true);
    this.saving.set(true);
    this.#statusMessage.show(
      this.#translations.translate('workshop.status.copying'),
      0,
    );

    const copyName = `${this.mapName()} — копия`.slice(0, 120);
    const payload: CreateMap = {
      name: copyName,
      description: 'Копия карты из публичной библиотеки',
      sourceMapId: sourceId,
    };

    try {
      const map = await firstValueFrom(this.#mapsService.create(payload));
      this.isReadOnly.set(false);
      this.#resetPublishedMapState();
      this.#rememberMap(map);
      await this.#setRoute(map.id);
      await this.#chunks.save(map.id, sourceId);
      await this.#resizeAndFitContent();
      const message = this.#translations.translate(
        'workshop.status.savedToDrafts',
        { name: map.name },
      );
      this.#statusMessage.show(message);
      this.#toasts.show(SuccessToastComponent, { message });
    } catch (error) {
      this.#showError(saveFailure(error, this.#translations));
    } finally {
      this.saving.set(false);
      this.busy.set(false);
    }
  }

  /** Загружает публичную карту в режиме просмотра. */
  async loadPublished(mapId: number) {
    if (!(await this.#confirmReplacement())) return;
    this.busy.set(true);
    let opening = false;
    this.#statusMessage.show(
      this.#translations.translate('workshop.status.loadingMap'),
      0,
    );
    try {
      const map = await firstValueFrom(
        this.#mapsService.getPublicMap(mapId, this.#silentErrors()),
      );

      opening = true;
      this.isReadOnly.set(true);
      this.canSaveCopy.set(false);
      this.#resetPublishedMapState();
      await this.#chunks.open(map.id, map.body, map.revision ?? 0);
      this.#shapes.resetHistory();
      this.generationConfig.set(null);

      this.mapId.set(null);
      this.publishedMapId.set(map.id);
      this.mapName.set(map.name);
      this.mapDescription.set(map.description ?? '');
      this.publishedMapLikesCount.set(map.likesCount);
      this.isPublishedMapLiked.set(map.isLiked);
      this.canSaveCopy.set(map.canCopy !== false);

      await this.#resizeAndFitContent();
      this.#statusMessage.show(
        this.#translations.translate('workshop.status.opened', {
          name: map.name,
        }),
      );
    } catch {
      if (opening) this.#resetFailedOpen();
      this.#showError(
        this.#translations.translate('workshop.status.publicLoadError'),
      );
    } finally {
      this.busy.set(false);
    }
  }

  /** Загружает личную карту и восстанавливает редактируемую сцену. */
  async load(mapId = this.mapId()) {
    if (!(await this.#confirmReplacement())) return;
    if (!mapId) {
      this.#statusMessage.show(
        this.#translations.translate('workshop.status.selectMap'),
      );
      return;
    }

    this.busy.set(true);
    let opening = false;
    this.#statusMessage.show(
      this.#translations.translate('workshop.status.loading'),
      0,
    );
    try {
      const map = await firstValueFrom(
        this.#mapsService.getOwned(mapId, this.#silentErrors()),
      );

      opening = true;
      this.isReadOnly.set(false);
      this.canSaveCopy.set(false);
      await this.#chunks.open(map.id, map.body, map.revision ?? 0);
      this.#shapes.resetHistory();
      this.generationConfig.set(
        isWorldGenerationConfig(map.generationConfig)
          ? map.generationConfig
          : null,
      );
      this.#resetPublishedMapState();

      this.#rememberMap(map);
      this.#panning.fitContent();
      this.#canvasManager.redraw();
      await this.#setRoute(map.id);
      this.#statusMessage.show(
        this.#translations.translate('workshop.status.loaded', {
          name: map.name,
        }),
      );
    } catch {
      if (opening) this.#resetFailedOpen();
      this.#showError(
        this.#translations.translate('workshop.status.loadError'),
      );
    } finally {
      this.busy.set(false);
    }
  }

  /** Переключает редактор на выбранную карту или создаёт новый черновик. */
  async selectMap(mapId: number | null) {
    if (mapId === null) {
      this.newMap();
      return;
    }
    await this.load(mapId);
  }

  /** Убирает частично загруженную сцену, чтобы её нельзя было сохранить под ID другой карты. */
  #resetFailedOpen() {
    this.#chunks.reset();
    this.#storage.clearStorage();
    this.#shapes.resetHistory();
    this.#forgetMapId();
    this.#resetPublishedMapState();
    this.generationConfig.set(null);
    this.isReadOnly.set(false);
    this.canSaveCopy.set(false);
    this.mapName.set('Новая карта');
    this.mapDescription.set('');
    this.#savedName = 'Новая карта';
    this.#savedDescription = '';
    this.#chunks.beginLocalDraft();
    this.#canvasManager.requestRedraw();
  }

  /** Проверяет наличие изменений текущей сцены без запросов к серверу. */
  hasUnsavedChanges(): boolean {
    if (this.isReadOnly()) return false;
    if (
      this.mapName().trim() !== this.#savedName ||
      this.mapDescription().trim() !== this.#savedDescription
    )
      return true;
    const mapId = this.mapId();
    if (
      this.#storage.shapes.size === 0 &&
      (mapId === null || !this.#chunks.hasSceneFor(mapId))
    )
      return false;
    return this.#chunks.hasUnsavedChanges();
  }

  /** Требует предупреждения браузера только при незавершённой или неудачной локальной записи. */
  hasPendingLocalWrites(): boolean {
    if (this.isReadOnly()) return false;
    return (
      this.#chunks.hasPendingLocalWrites() ||
      this.mapName().trim() !== this.#savedName ||
      this.mapDescription().trim() !== this.#savedDescription
    );
  }

  /** Проверяет содержимое карты, включая ещё не загруженные серверные чанки. */
  hasContent(): boolean {
    return this.#chunks.hasContent();
  }

  /** Подтверждает отказ от несохранённых изменений перед выбранным переходом. */
  async #confirmReplacement(): Promise<boolean> {
    if (this.busy() || this.saving() || this.#confirmingReplacement)
      return false;
    if (!this.hasUnsavedChanges()) return true;

    this.#confirmingReplacement = true;
    try {
      const confirmed = await firstValueFrom(
        this.#modals
          .show<boolean>(
            ConfirmationModalComponent,
            {
              title: 'Продолжить без сохранения?',
              subtitle:
                'Несохранённые изменения текущей карты и её локальный черновик будут удалены. Сохранённая на сервере карта останется без изменений.',
              agreeBtnText: 'Удалить черновик и продолжить',
              rejectBtnText: 'Остаться',
            },
            this.#destroyRef,
          )
          .pipe(take(1), defaultIfEmpty(false)),
      );
      if (confirmed !== true) return false;
      this.busy.set(true);
      try {
        await this.#chunks.discardCurrentDraft();
        return true;
      } finally {
        this.busy.set(false);
      }
    } catch (error) {
      this.#showError(saveFailure(error, this.#translations));
      return false;
    } finally {
      this.#confirmingReplacement = false;
    }
  }

  /** Сбрасывает текущую сцену и начинает новый локальный черновик. */
  async newMap() {
    if (!(await this.#confirmReplacement())) return;
    this.generationConfig.set(null);
    this.#chunks.reset();
    this.#shapes.resetHistory();
    this.isReadOnly.set(false);
    this.canSaveCopy.set(false);
    this.#forgetMapId();
    this.mapName.set('Новая карта');
    this.mapDescription.set('');
    this.#savedName = 'Новая карта';
    this.#savedDescription = '';
    this.#resetPublishedMapState();
    this.#storage.clearStorage();
    this.#chunks.beginLocalDraft();
    this.#panning.fitContent();
    this.#canvasManager.redraw();
    void this.#router.navigate([], {
      relativeTo: this.#route,
      queryParams: { new: true, mapId: null, viewMapId: null },
      replaceUrl: true,
    });
    this.#statusMessage.show(
      this.#translations.translate('workshop.status.draftCreated'),
    );
  }

  /** Переключает отметку «нравится» для открытой публичной карты. */
  async togglePublishedMapLike() {
    const mapId = this.publishedMapId();
    if (!mapId || !this.isAuthorized() || this.isUpdatingLike()) return;

    this.isUpdatingLike.set(true);
    try {
      const request = this.isPublishedMapLiked()
        ? this.#mapsService.unlike(mapId)
        : this.#mapsService.like(mapId);
      const result = await firstValueFrom(request);
      this.isPublishedMapLiked.set(result.isLiked);
      this.publishedMapLikesCount.set(result.likesCount);
    } catch {
      this.#statusMessage.show(
        this.#translations.translate('workshop.status.likeError'),
      );
    } finally {
      this.isUpdatingLike.set(false);
    }
  }

  /** Показывает ошибку поверх редактора и сохраняет её в статусе меню карты. */
  #showError(message: string) {
    this.#statusMessage.show(message);
    this.#toasts.show(ErrorToastComponent, { message });
  }

  /** Обновляет выбранную карту и сохраняет её идентификатор между сеансами. */
  #rememberMap(map: MapSummary) {
    this.maps.update((items) => [
      map,
      ...items.filter((item) => item.id !== map.id),
    ]);
    this.mapId.set(map.id);
    this.mapName.set(map.name);
    this.mapDescription.set(map.description ?? '');
    this.#savedName = map.name;
    this.#savedDescription = map.description ?? '';
    localStorage.setItem(
      BROWSER_STORAGE_KEYS.local.workshop.mapId,
      String(map.id),
    );
  }

  /** Читает из браузерного хранилища последний выбранный идентификатор карты. */
  #readMapId() {
    const id = Number(
      localStorage.getItem(BROWSER_STORAGE_KEYS.local.workshop.mapId),
    );
    return Number.isInteger(id) && id > 0 ? id : null;
  }

  /** Сбрасывает выбранную карту и удаляет её идентификатор из браузера. */
  #forgetMapId() {
    this.mapId.set(null);
    localStorage.removeItem(BROWSER_STORAGE_KEYS.local.workshop.mapId);
  }

  /** Очищает локальное состояние открытой публичной карты. */
  #resetPublishedMapState() {
    this.publishedMapId.set(null);
    this.publishedMapLikesCount.set(0);
    this.isPublishedMapLiked.set(false);
  }

  /** Создаёт контекст запроса, который обрабатывает ошибку локально. */
  #silentErrors() {
    return new HttpContext().set(BYPASS_GLOBAL_ERROR, true);
  }

  /** Обновляет query-параметр маршрута для выбранной личной карты. */
  #setRoute(mapId: number) {
    return this.#router.navigate([], {
      relativeTo: this.#route,
      queryParams: { mapId, new: null, viewMapId: null },
      replaceUrl: true,
    });
  }

  /** Пересчитывает размеры холста и вписывает загруженную сцену после кадра. */
  #resizeAndFitContent() {
    return new Promise<void>((resolve) => {
      requestAnimationFrame(() => {
        this.#canvasSize.resizeCanvas(false);
        this.#panning.fitContent();
        this.#canvasManager.redraw();
        resolve();
      });
    });
  }
}
