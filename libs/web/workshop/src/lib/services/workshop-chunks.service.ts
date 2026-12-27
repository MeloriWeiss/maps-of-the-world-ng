import type {
  PageResponse,
  SceneResponse,
  SceneGeometryResponse,
  SceneGeometryRequest,
  ContainerRecord,
  TileImage,
  SceneObjectPage,
  PageUpload,
} from '../interfaces/workshop-chunks';
import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import {
  HttpClient,
  HttpErrorResponse,
  HttpParams,
} from '@angular/common/http';
import { defaultIfEmpty, firstValueFrom, Subject, take, takeUntil } from 'rxjs';
import { ConfirmationModalComponent, ModalService } from '@wm/web/common-ui';
import {
  createEmptyMapSceneHeader,
  intersectsBounds,
  isMapChunkBody,
  isMapSceneHeaderV4,
  MapPreviewDescriptor,
  MapSceneHeaderV4,
  MapScenePageDescriptor,
  mapCellOf,
  mapGeometryZoomBand,
  mapChunkSize,
  mapPreviewBounds,
  mapOverviewLevel,
  mapPreviewPixels,
  mapPreviewMaxLevel,
  mapWorldHalfSize,
  WorldBounds,
} from '@wm/shared/workshop';
import { NodesTypes } from '../consts';
import { WorkshopSceneGraphStorageService } from './workshop-scene-graph-storage.service';
import type {
  SerializedChunkShape,
  SerializedNode,
} from '../interfaces/workshop-scene-graph-storage';
import { GraphNode, ShapeNode } from '../nodes';
import { WorkshopCoordsService } from './workshop-coords.service';
import { CurrentAccountStore } from '@wm/web/data-access/profile';
import { WorkshopModeService } from './workshop-mode.service';
import { WorkshopSceneDraftStore } from './workshop-scene-draft.store';
import {
  PreparedSceneCommit,
  SceneContainerChange,
} from './scene-commit.types';
import { WorkshopSceneCommitCoordinator } from './workshop-scene-commit-coordinator';
import { SceneOperationJournal } from './scene-operation-journal';
import { SceneDraftRepository } from './scene-draft.repository';
import { createSceneMutation } from './scene-history';
import { canvasColor } from '../rendering/palette';
import { SCENE_SAVE_LIMITS } from '../consts/scene-save';
import { WORKSHOP_RENDERING } from '../consts/workshop-rendering';
import { WORKSHOP_STREAMING } from '../consts/workshop-streaming';
import { ScenePageBodyCache } from './scene-page-body-cache';
import { SceneViewportCoverage } from './scene-viewport-coverage';
import { uncoveredSceneBounds } from './utils/uncovered-scene-bounds';
import { equalSceneContainers } from './utils/scene-container-changes';
import {
  pageKey,
  cellKey,
  tileKey,
  contains,
  unionBounds,
} from './utils/workshop-chunk-geometry';

const utf8 = new TextEncoder();

/** Загружает и кэширует страницы объектов и тайлы превью карты. */
@Injectable()
export class WorkshopChunksService {
  readonly #destroyRef = inject(DestroyRef);
  readonly #modals = inject(ModalService);
  #http = inject(HttpClient);
  #storage = inject(WorkshopSceneGraphStorageService);
  #coords = inject(WorkshopCoordsService);
  #account = inject(CurrentAccountStore);
  #mode = inject(WorkshopModeService);
  #draftStore = new WorkshopSceneDraftStore();
  #commits = inject(WorkshopSceneCommitCoordinator);

  #draftTimer: ReturnType<typeof setTimeout> | null = null;
  #epoch = 0;
  #mapId: number | null = null;
  #header: MapSceneHeaderV4 | null = null;
  #pages = new Map<string, MapScenePageDescriptor>();
  #loaded = new Set<string>();
  #pageIds = new Map<string, Set<string>>();
  #clean = new Map<string, string>();
  #baselineRecords = new Map<string, SerializedChunkShape>();
  #dirtyPages = new Set<string>();
  #pageBodies = new ScenePageBodyCache();
  #pageImports = new Map<string, Promise<void>>();
  #parentRequests = new Map<string, Promise<void>>();
  #restoringAreas = new Map<string, Promise<void>>();
  #allGeometryResident = false;
  #supportsCachedPages = false;
  #supportsViewportGeometry = false;
  #partialPages = new Set<string>();
  #viewportCoverage = new SceneViewportCoverage();
  #geometryCancelled = new Subject<void>();
  #geometrySequence = 0;
  #geometryRequest: SceneGeometryRequest | null = null;
  #geometryFailedSignature = '';

  #covered: WorldBounds[] = [];
  #discovering = new Map<string, Promise<void>>();
  #discoveringAreas = new Map<string, WorldBounds>();

  #tiles = new Map<string, TileImage>();
  #maxTiles = 480;
  #tilePending = new Map<string, Promise<TileImage | null>>();
  #tileMissing = new Set<string>();
  #tileFailed = new Set<string>();
  #tileBlocks = new Set<string>();
  #tileBlockPending = new Map<string, Promise<void>>();
  #tileBlockFailed = new Set<string>();
  #availableTiles = new Map<string, number>();
  #tilePackPending = new Map<string, Promise<void>>();
  #tilePackFailed = new Set<string>();

  #tileRequestTimer: ReturnType<typeof setTimeout> | null = null;
  #tileRequestSignature = '';
  #tileRequestLevel: number | null = null;
  #tileLevelIdleUntil = 0;
  #knownContainers = new Set<string>();
  #baselineContainers = new Map<string, SceneContainerChange>();

  #forceDetails = false;
  #viewportCancelled = new Subject<void>();
  #remoteSceneEmpty = false;
  #viewportDetached = false;
  #opening = false;
  #saving = false;
  #recoveryBaseRevision: number | null = null;
  #preparedCommit: PreparedSceneCommit | null = null;
  #draftTargetMapId: number | null = null;
  #draftRecoveryError = false;
  #journal: SceneOperationJournal | null = null;
  #journalCaptureError: Error | null = null;
  #draftWriteFailed = false;
  readonly #draftWriteTasks = new Set<Promise<void>>();
  #saveFetchedCells = new Set<string>();
  revision = 0;
  changed: () => void = () => undefined;
  /** Обновляет только изображение обзора, не перезапуская подготовку геометрии. */
  previewChanged: () => void = () => undefined;
  readonly loading = signal(false);
  readonly error = signal('');
  readonly canEditViewport = signal(true);
  readonly saveProgress = signal(0);
  readonly sceneMapId = signal<number | null>(null);
  readonly sceneRevision = signal(0);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.reset());
  }

  /** Сбрасывает состояние загруженной сцены и освобождает временные ресурсы. */
  reset() {
    this.#viewportCancelled.next();
    this.#journal = null;
    this.#journalCaptureError = null;
    this.#draftWriteFailed = false;
    this.#storage.persistCompletedOperation = null;
    this.#epoch += 1;

    if (this.#draftTimer) clearTimeout(this.#draftTimer);
    this.#draftTimer = null;
    if (this.#tileRequestTimer) clearTimeout(this.#tileRequestTimer);
    this.#tileRequestTimer = null;
    this.#tileRequestSignature = '';

    this.#releaseSceneCache();
    this.#header = null;
    this.#mapId = null;
    this.#baselineContainers.clear();

    this.sceneMapId.set(null);
    this.sceneRevision.set(0);
    this.#forceDetails = false;
    this.#remoteSceneEmpty = false;
    this.#viewportDetached = false;
    this.#opening = false;
    this.#saving = false;
    this.revision = 0;
    this.#recoveryBaseRevision = null;
    this.#preparedCommit = null;
    this.#draftTargetMapId = null;
    this.#draftRecoveryError = false;
    this.#storage.sceneBounds = null;
    this.#storage.persistRemoteDraft = null;

    this.loading.set(false);
    this.error.set('');
    this.saveProgress.set(0);
    this.canEditViewport.set(true);
  }

  /**
   * Открывает сцену карты и восстанавливает её локальные данные.
   *
   * @param id Идентификатор карты.
   * @param raw Сериализованный заголовок сцены.
   * @param revision Версия сцены, которую необходимо открыть.
   */
  async open(id: number, raw: string, revision = 0) {
    this.reset();
    this.#opening = true;
    const value: unknown = JSON.parse(raw);
    if (!isMapSceneHeaderV4(value)) throw new Error('Unsupported map format');

    this.#mapId = id;
    this.revision = revision;
    this.#header = value;
    this.sceneMapId.set(id);
    this.sceneRevision.set(revision);
    this.#storage.importSceneRoot(value.rootId);
    this.#knownContainers.add(value.rootId);
    this.#storage.sceneBounds = value.bounds;
    const epoch = this.#epoch;
    const scene = await firstValueFrom(
      this.#http
        .get<SceneResponse>(`/api/maps/${id}/scene`)
        .pipe(takeUntil(this.#viewportCancelled)),
      { defaultValue: null },
    );
    if (scene === null || epoch !== this.#epoch) return;
    if (!isMapSceneHeaderV4(scene) || scene.revision !== revision)
      throw new Error('Map changed while opening');
    this.#header = scene;
    this.#supportsCachedPages = scene.supportsCachedPages === true;
    this.#supportsViewportGeometry = scene.supportsViewportGeometry === true;
    this.#remoteSceneEmpty = scene.isEmpty === true;
    this.#storage.sceneBounds = scene.bounds;
    await this.#ensureParents([scene.rootId], true);
    if (epoch !== this.#epoch) return;
    this.#opening = false;
    await this.#loadBootstrapTiles(scene.bootstrap);
    if (epoch !== this.#epoch) return;
    await this.#restorePendingCommit(id, revision);
    await this.#restoreDraft(id, revision);
    if (!this.#mode.isReadOnly() && !this.#draftRecoveryError)
      this.#activateJournal(id, revision);
    this.#storage.persistRemoteDraft = () => this.#saveDraft();
    this.#forceDetails = revision === 0;
    this.changed();
  }

  /** Проверяет, загружена ли сцена указанной карты. */
  hasSceneFor(id: number) {
    return this.#mapId === id && this.#header !== null;
  }

  /** Учитывает и серверные объекты, ещё не загруженные в текущий viewport. */
  hasContent(): boolean {
    return this.#storage.shapes.size > 0 || this.#hasRemoteContent();
  }

  /** Завершает старые локальные записи перед подтверждённой заменой сцены. */
  async prepareSceneReplacement() {
    const accountId = this.#account.user()?.id;
    const mapId = this.#draftTargetMapId ?? this.#mapId;
    if (this.#draftTimer) clearTimeout(this.#draftTimer);
    this.#draftTimer = null;
    await Promise.allSettled([...this.#draftWriteTasks]);
    const journal = this.#journal;
    this.#journal = null;
    this.#storage.persistCompletedOperation = null;
    await journal?.discard();
    if (accountId !== undefined && mapId !== null) {
      await this.#draftStore.removeCommit(accountId, mapId);
      await this.#draftStore.remove(accountId, mapId);
    }
    this.#preparedCommit = null;
    this.#draftRecoveryError = false;
    this.#draftWriteFailed = false;
    this.#recoveryBaseRevision = null;
    this.#journalCaptureError = null;
    this.#journal = null;
    this.#storage.persistCompletedOperation = null;
    this.#activateJournal(
      this.#header ? (this.#mapId ?? undefined) : undefined,
      this.#header ? this.revision : 0,
    );
  }

  /**
   * Останавливает загрузку прежнего холста после его очистки.
   * Сохраняет ID и ревизию для атомарной замены серверной сцены;
   * геометрия, превью и метаданные прежнего рабочего набора освобождаются.
   * Ответы уже отправленных запросов игнорируются по эпохе.
   */
  clearViewport() {
    this.#epoch++;
    this.#viewportDetached = true;
    this.#opening = false;
    this.#viewportCancelled.next();
    if (this.#tileRequestTimer) clearTimeout(this.#tileRequestTimer);
    this.#tileRequestTimer = null;
    this.#tileRequestSignature = '';
    this.#releaseSceneCache();
    this.loading.set(false);
    this.canEditViewport.set(!this.#saving);
  }

  /** Освобождает рабочий набор прежней сцены, сохраняя серверный ID и ревизию. */
  #releaseSceneCache() {
    this.#geometryCancelled.next();
    this.#geometrySequence++;
    this.#geometryRequest = null;
    this.#geometryFailedSignature = '';
    this.#viewportCoverage.clear();
    this.#partialPages.clear();
    this.#supportsViewportGeometry = false;
    this.#tileRequestLevel = null;
    this.#tileLevelIdleUntil = 0;
    for (const tile of this.#tiles.values())
      if (tile.url) URL.revokeObjectURL(tile.url);

    this.#tiles.clear();
    this.#tilePending.clear();
    this.#tileMissing.clear();
    this.#tileFailed.clear();
    this.#tileBlocks.clear();
    this.#tileBlockPending.clear();
    this.#tileBlockFailed.clear();
    this.#tilePackPending.clear();
    this.#tilePackFailed.clear();
    this.#availableTiles.clear();
    this.#saveFetchedCells.clear();

    this.#pages.clear();
    this.#loaded.clear();
    this.#pageIds.clear();
    this.#clean.clear();
    this.#baselineRecords.clear();
    this.#dirtyPages.clear();
    this.#pageBodies.clear();
    this.#pageImports.clear();
    this.#parentRequests.clear();
    this.#restoringAreas.clear();
    this.#allGeometryResident = false;
    this.#supportsCachedPages = false;
    this.#covered = [];
    this.#discovering.clear();
    this.#discoveringAreas.clear();

    this.#knownContainers.clear();
    this.#baselineContainers.clear();
  }

  /** Сменённый корень относится к новому локальному холсту, а не к загруженной карте. */
  #hasRemoteContent() {
    return (
      this.#header !== null &&
      !this.#opening &&
      !this.#viewportDetached &&
      !this.#remoteSceneEmpty &&
      this.#header.rootId === this.#storage.nodesRoot().id
    );
  }

  /** Проверяет изменения сцены без подготовки PNG, запросов геометрии и записи черновика. */
  hasUnsavedChanges(): boolean {
    if (
      this.#header === null ||
      this.#preparedCommit !== null ||
      this.#draftRecoveryError ||
      this.#dirtyPages.size > 0 ||
      this.#storage.deletedShapeIds.size > 0 ||
      this.#containerChanges().length > 0
    )
      return true;

    const savedIds = new Set<string>();
    for (const [key, ids] of this.#pageIds) {
      if (!this.#loaded.has(key)) continue;
      if (this.#signature(ids) !== this.#clean.get(key)) return true;
      for (const id of ids) savedIds.add(id);
    }

    return [...this.#storage.shapes.keys()].some((id) => !savedIds.has(id));
  }

  /**
   * Рисует обзор одним проходом по кэшу для всего кадра.
   * Рендерер накладывает подробные тайлы поверх обзора и очищает их область.
   */
  drawOverview(ctx: CanvasRenderingContext2D, area: WorldBounds) {
    if (!this.#hasRemoteContent()) return;
    let drawn = false;

    const transform = ctx.getTransform();
    const left = Math.round(area.x * transform.a + transform.e);
    const top = Math.round(area.y * transform.d + transform.f);
    const right = Math.round((area.x + area.width) * transform.a + transform.e);
    const bottom = Math.round(
      (area.y + area.height) * transform.d + transform.f,
    );
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.beginPath();
    ctx.rect(left, top, right - left, bottom - top);
    ctx.clip();
    ctx.setTransform(transform);

    for (const [key, tile] of [...this.#tiles].sort(
      ([a], [b]) => Number(b.split(':')[0]) - Number(a.split(':')[0]),
    )) {
      const [level, x, y] = key.split(':').map(Number);
      const bounds = mapPreviewBounds(level, x, y);
      if (!intersectsBounds(bounds, area)) continue;

      let parentX = x,
        parentY = y;
      let coveredByParent = false;
      for (
        let parentLevel = level + 1;
        parentLevel <= mapPreviewMaxLevel;
        parentLevel++
      ) {
        parentX = Math.floor(parentX / 2);
        parentY = Math.floor(parentY / 2);
        if (this.#tiles.has(tileKey(parentLevel, parentX, parentY))) {
          coveredByParent = true;
          break;
        }
      }

      const fade = coveredByParent
        ? Math.min(1, (performance.now() - tile.created) / 180)
        : 1;
      this.#drawPreviewTile(ctx, tile.image, bounds, fade);
      if (fade < 1) this.previewChanged();
      this.#tiles.delete(key);
      this.#tiles.set(key, tile);
      drawn = true;
    }

    ctx.restore();
    return drawn;
  }

  /** Рисует обзорный тайл с учётом экранного преобразования и плавного появления. */
  #drawPreviewTile(
    ctx: CanvasRenderingContext2D,
    image: HTMLImageElement | HTMLCanvasElement,
    bounds: WorldBounds,
    fade: number,
  ) {
    const transform = ctx.getTransform();
    const left = Math.round(bounds.x * transform.a + transform.e);
    const top = Math.round(bounds.y * transform.d + transform.f);
    const right = Math.round(
      (bounds.x + bounds.width) * transform.a + transform.e,
    );
    const bottom = Math.round(
      (bounds.y + bounds.height) * transform.d + transform.f,
    );
    if (right <= left || bottom <= top) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (fade === 1) ctx.clearRect(left, top, right - left, bottom - top);
    ctx.globalAlpha *= fade;
    ctx.drawImage(image, left, top, right - left, bottom - top);
    ctx.restore();
  }

  /** Проверяет, доступен ли обзорный тайл для заданных границ. */
  hasOverviewFor(bounds: WorldBounds): boolean {
    const targetLevel = this.#viewportPreviewLevel(this.#coords.worldViewport);
    for (let level = targetLevel; level <= mapPreviewMaxLevel; level++) {
      const size = mapChunkSize * 2 ** level;
      const x = Math.floor(bounds.x / size),
        y = Math.floor(bounds.y / size);
      if (
        x !== Math.ceil((bounds.x + bounds.width) / size) - 1 ||
        y !== Math.ceil((bounds.y + bounds.height) / size) - 1
      )
        continue;
      if (this.#tiles.has(tileKey(level, x, y))) return true;
    }
    return false;
  }

  /** Проверяет, завершена ли загрузка данных сцены для заданной области. */
  ready(bounds: WorldBounds) {
    if (!this.#hasRemoteContent() || this.#allGeometryResident) return true;
    if (
      this.#supportsViewportGeometry &&
      this.#viewportCoverage.covers(
        bounds,
        mapGeometryZoomBand(this.#coords.zoom).bucket,
      )
    )
      return true;
    if (uncoveredSceneBounds(bounds, this.#covered).length) return false;
    return [...this.#pages].every(
      ([key, page]) =>
        !intersectsBounds(page.bounds, bounds) ||
        (this.#loaded.has(key) && !this.#partialPages.has(key)),
    );
  }

  /** Новый сервер поддерживает отдельную загрузку фигур вместо полных страниц. */
  get usesViewportGeometry() {
    return (
      this.#supportsViewportGeometry &&
      !this.#allGeometryResident &&
      this.#hasRemoteContent()
    );
  }

  /**
   * Обновляет готовность текущего экрана и загружает геометрию с запасом для растеризации.
   * Расширенная область не меняет порог обзорного режима и доступность редактирования.
   */
  update(viewport: WorldBounds, preparationBounds: WorldBounds = viewport) {
    this.canEditViewport.set(!this.#saving && this.ready(viewport));
    if (
      !this.#header ||
      this.#mapId === null ||
      !this.#hasRemoteContent() ||
      this.#allGeometryResident ||
      this.#saving
    )
      return;

    if (this.usesViewportGeometry) {
      if (!this.#forceDetails && this.#coords.zoom * mapChunkSize < 80)
        this.#scheduleViewportTiles(viewport);
      this.#updateViewportGeometry(viewport, preparationBounds);
      return;
    }
    this.#scheduleViewportTiles(viewport);
    if (!this.#forceDetails) {
      const overviewOnly = (this.#header.previewMinLevel ?? 0) > 0;
      const overviewSize = Math.max(
        this.#header.bounds.width,
        this.#header.bounds.height,
      );
      const viewportSize = Math.max(viewport.width, viewport.height);
      if (
        overviewOnly
          ? viewportSize > overviewSize * SCENE_SAVE_LIMITS.overviewDetailRatio
          : this.#coords.zoom * mapChunkSize < 80
      )
        return;
    }

    const loadingBounds = unionBounds(viewport, preparationBounds);
    const margin = Math.min(
      mapChunkSize,
      Math.max(viewport.width, viewport.height) * 0.3,
    );
    const step = mapChunkSize * 4;
    const left = Math.max(
      -mapWorldHalfSize,
      Math.floor((loadingBounds.x - margin) / step) * step,
    );
    const top = Math.max(
      -mapWorldHalfSize,
      Math.floor((loadingBounds.y - margin) / step) * step,
    );
    const right = Math.min(
      mapWorldHalfSize,
      Math.ceil((loadingBounds.x + loadingBounds.width + margin) / step) * step,
    );
    const bottom = Math.min(
      mapWorldHalfSize,
      Math.ceil((loadingBounds.y + loadingBounds.height + margin) / step) *
        step,
    );
    const area = { x: left, y: top, width: right - left, height: bottom - top };
    if (area.width > mapChunkSize * 64 || area.height > mapChunkSize * 64)
      return;

    const missingPages = [...this.#pages].some(
      ([key, page]) =>
        intersectsBounds(page.bounds, area) && !this.#loaded.has(key),
    );
    const unknown = uncoveredSceneBounds(area, this.#covered);
    if (unknown.length) {
      const scheduled = [...this.#discoveringAreas]
        .filter(([key]) => key.startsWith('true:'))
        .map(([, bounds]) => bounds);
      const uncovered = uncoveredSceneBounds(area, [
        ...this.#covered,
        ...scheduled,
      ]);
      for (const bounds of uncovered) {
        if (this.#discovering.size >= WORKSHOP_STREAMING.concurrentAreas) break;
        void this.#discover(bounds, true).catch(() => undefined);
      }
    } else if (missingPages && !this.#restoringAreas.size)
      void this.#restoreKnownArea(area).catch(() =>
        this.error.set('Не удалось восстановить страницы карты.'),
      );

    if (this.#loaded.size > WORKSHOP_STREAMING.loadedPages) this.#evict(area);
  }

  /**
   * Загружает экран с небольшим запасом, независимо от очереди растеризации.
   * Полнота относится к диапазону масштаба, а не ко всей странице хранения.
   */
  #updateViewportGeometry(
    viewport: WorldBounds,
    preparationBounds: WorldBounds,
  ) {
    if (!this.#forceDetails && this.#coords.zoom * mapChunkSize < 80) {
      if (this.#geometryRequest) this.#cancelViewportGeometry();
      return;
    }
    const marginX = viewport.width * WORKSHOP_STREAMING.viewportMarginRatio;
    const marginY = viewport.height * WORKSHOP_STREAMING.viewportMarginRatio;
    const requested = unionBounds(preparationBounds, {
      x: viewport.x - marginX,
      y: viewport.y - marginY,
      width: viewport.width + marginX * 2,
      height: viewport.height + marginY * 2,
    });
    const left = Math.max(-mapWorldHalfSize, requested.x);
    const top = Math.max(-mapWorldHalfSize, requested.y);
    const right = Math.min(mapWorldHalfSize, requested.x + requested.width);
    const bottom = Math.min(mapWorldHalfSize, requested.y + requested.height);
    const area = { x: left, y: top, width: right - left, height: bottom - top };
    if (
      area.width <= 0 ||
      area.height <= 0 ||
      area.width > mapChunkSize * WORKSHOP_STREAMING.discoverySideCells ||
      area.height > mapChunkSize * WORKSHOP_STREAMING.discoverySideCells
    ) {
      if (this.#geometryRequest) this.#cancelViewportGeometry();
      return;
    }

    const bucket = mapGeometryZoomBand(this.#coords.zoom).bucket;
    // Запас пополняется только после выхода обязательной области за его пределы.
    // Иначе сдвиг камеры на один пиксель снова потребовал бы весь запас вокруг неё.
    const required = unionBounds(viewport, preparationBounds);
    if (this.#viewportCoverage.covers(required, bucket)) {
      if (this.#geometryRequest) this.#cancelViewportGeometry();
    } else if (
      !this.#geometryRequest ||
      this.#geometryRequest.bucket !== bucket ||
      !contains(this.#geometryRequest.bounds, required)
    ) {
      const signature = `${bucket}:${JSON.stringify(area)}`;
      if (signature !== this.#geometryFailedSignature)
        void this.#loadViewportGeometry(area, bucket, signature);
    }
    if (this.#loaded.size > WORKSHOP_STREAMING.loadedPages) this.#evict(area);
  }

  /** Останавливает только сетевую работу экрана; PNG и рендер имеют свои очереди. */
  #cancelViewportGeometry() {
    this.#geometrySequence++;
    this.#geometryCancelled.next();
    this.#geometryRequest = null;
    this.loading.set(this.#discovering.size > 0);
  }

  /** Ограничивает URL списком уже загруженных частей, защищённых от выгрузки областью запроса. */
  #knownViewportParts(area: WorldBounds) {
    const ids: string[] = [];
    for (const [key, page] of this.#pages) {
      if (!this.#loaded.has(key) || !intersectsBounds(page.bounds, area))
        continue;
      for (const id of this.#pageIds.get(key) ?? []) {
        if (id.length > 100 || !this.#storage.shapes.has(id)) continue;
        const next = [...ids, id];
        if (
          encodeURIComponent(JSON.stringify(next)).length >
          WORKSHOP_STREAMING.knownPartsQueryBytes
        )
          return ids;
        ids.push(id);
        if (ids.length >= WORKSHOP_STREAMING.knownPartsPerRequest) return ids;
      }
    }
    return ids;
  }

  /** Получает ограниченные пакеты фигур и не допускает импорта ответа прежнего экрана. */
  async #loadViewportGeometry(
    area: WorldBounds,
    bucket: number,
    signature: string,
  ) {
    this.#cancelViewportGeometry();
    const id = this.#mapId;
    if (id === null) return;
    const epoch = this.#epoch;
    const sequence = this.#geometrySequence;
    const zoom = this.#coords.zoom;
    const knownParts = JSON.stringify(this.#knownViewportParts(area));
    const current = () =>
      epoch === this.#epoch && sequence === this.#geometrySequence;
    this.#geometryRequest = { bounds: area, bucket };
    this.loading.set(true);
    let cursor: string | null = null;
    const cursors = new Set<string>();

    try {
      do {
        let params = new HttpParams({
          fromObject: {
            ...area,
            revision: this.revision,
            zoom,
            knownParts,
          },
        });
        if (cursor !== null) params = params.set('cursor', cursor);
        const result: SceneGeometryResponse | null = await firstValueFrom(
          this.#http
            .get<SceneGeometryResponse>(`/api/maps/${id}/geometry`, { params })
            .pipe(
              takeUntil(this.#viewportCancelled),
              takeUntil(this.#geometryCancelled),
            ),
          { defaultValue: null },
        );
        if (!result || !current()) return;
        if (result.zoomBucket !== bucket)
          throw new Error('Invalid geometry zoom range');
        await this.#importViewportGeometry(result, current);
        if (!current()) return;
        cursor = result.nextCursor;
        if (cursor && cursors.has(cursor))
          throw new Error('Repeated geometry cursor');
        if (cursor) cursors.add(cursor);
        this.changed();
      } while (cursor);

      this.#viewportCoverage.add(area, bucket);
      this.canEditViewport.set(
        !this.#saving && this.ready(this.#coords.worldViewport),
      );
      this.changed();
    } catch {
      if (current()) {
        this.#geometryFailedSignature = signature;
        this.error.set(
          'Не удалось загрузить фигуры экрана. Повторите загрузку.',
        );
      }
    } finally {
      if (current()) {
        this.#geometryRequest = null;
        this.loading.set(this.#discovering.size > 0);
      }
    }
  }

  /** Импортирует пакет одним обновлением графа; частичные страницы не попадают в кэш полных тел. */
  async #importViewportGeometry(
    result: SceneGeometryResponse,
    current: () => boolean,
  ) {
    const input: unknown[] = result.items.map((item) =>
      JSON.parse(item.record),
    );
    if (!isMapChunkBody(input)) throw new Error('Invalid viewport geometry');
    if (!current()) return;
    this.#storage.importSceneContainers(result.containers);
    for (const container of result.containers) {
      this.#knownContainers.add(container.id);
      if (!this.#baselineContainers.has(container.id))
        this.#baselineContainers.set(container.id, {
          ...container,
          parentId: container.parentId ?? undefined,
          kind: container.kind === 'layer' ? 'layer' : 'group',
        });
    }
    const records = input as unknown as SerializedChunkShape[];
    await this.#storage.importChunkData(
      records.filter(
        (record) => !this.#storage.deletedShapeIds.has(record.shape.id),
      ),
      current,
    );
    if (!current()) return;

    for (let index = 0; index < records.length; index++) {
      const record = records[index];
      const page = result.items[index].page;
      const key = pageKey(page);
      if (this.#loaded.has(key) && !this.#partialPages.has(key)) continue;
      this.#pages.set(key, page);
      const ids = this.#pageIds.get(key) ?? new Set<string>();
      ids.add(record.shape.id);
      this.#pageIds.set(key, ids);
      this.#baselineRecords.set(record.shape.id, structuredClone(record));
      this.#partialPages.add(key);
      this.#loaded.add(key);
    }
    for (const key of new Set(result.items.map((item) => pageKey(item.page)))) {
      if (!this.#partialPages.has(key)) continue;
      const baseline = [...(this.#pageIds.get(key) ?? [])].flatMap((id) => {
        const record = this.#baselineRecords.get(id);
        return record ? [record] : [];
      });
      this.#clean.set(key, this.#recordsSignature(baseline));
    }
  }

  /** Не разрешает правку новой области до отложенной проверки её геометрии. */
  suspendViewportEditing() {
    this.canEditViewport.set(
      !this.#saving && this.ready(this.#coords.worldViewport),
    );
  }

  /** Сбрасывает состояния ошибок и повторно запрашивает недостающие данные. */
  retry() {
    this.#geometryFailedSignature = '';
    this.#tileMissing.clear();
    this.#tileFailed.clear();
    this.#tileBlockFailed.clear();
    this.#tilePackFailed.clear();
    this.#tileRequestSignature = '';
    this.error.set('');
    this.changed();
  }

  /** Принудительно включает загрузку подробных данных текущей области. */
  loadViewportDetails() {
    this.#forceDetails = true;
    this.retry();
  }

  /** Начинает локальный черновик для авторизованного пользователя. */
  beginLocalDraft() {
    const accountId = this.#account.user()?.id;
    if (accountId !== undefined) this.#activateJournal(undefined, 0);
  }

  /** Активирует журнал локальных операций для текущего документа и ревизии. */
  #activateJournal(mapId: number | undefined, revision: number) {
    const accountId = this.#account.user()?.id;
    if (accountId === undefined) return;
    const journal = new SceneOperationJournal((error) => {
      if (this.#journal !== journal) return;
      this.canEditViewport.set(false);
      this.error.set(
        error instanceof Error
          ? error.message
          : 'Не удалось записать изменение карты в браузере. Повторите сохранение.',
      );
    });
    journal.activate(accountId, mapId, revision, () =>
      firstValueFrom(
        this.#modals
          .show<boolean>(
            ConfirmationModalComponent,
            {
              title: 'Заменить локальный черновик?',
              subtitle:
                'В браузере осталась другая несохранённая карта. Хранится только один черновик. При продолжении прежние локальные изменения будут удалены.',
              agreeBtnText: 'Заменить черновик',
              rejectBtnText: 'Оставить прежний',
            },
            this.#destroyRef,
          )
          .pipe(take(1), defaultIfEmpty(false)),
      ).then((confirmed) => confirmed === true),
    );
    this.#journal = journal;
    this.#storage.persistCompletedOperation = (mutation, direction) => {
      try {
        journal.capture(mutation, direction);
      } catch (error) {
        this.#journalCaptureError =
          error instanceof Error
            ? error
            : new Error('Local scene capture failed');
        this.error.set(
          'Не удалось подготовить изменение карты для локального сохранения.',
        );
      }
    };
  }

  /** Проверяет, заблокирована ли запись до разрешения конфликта локального черновика. */
  requiresDraftRecovery(): boolean {
    return this.#draftRecoveryError;
  }

  /** Освобождает текущий черновик после подтверждения пользователя, не сохраняя повреждённую сцену. */
  async discardCurrentDraft() {
    const accountId = this.#account.user()?.id;
    const mapId = this.#draftTargetMapId ?? this.#mapId;
    const journal = this.#journal;
    const writes = [...this.#draftWriteTasks];
    this.reset();
    await Promise.allSettled(writes);
    await journal?.discard();
    if (accountId !== undefined && mapId !== null) {
      await new SceneDraftRepository().discardMap(accountId, mapId);
    }
    this.#storage.clearStorage();
    this.changed();
  }

  /** Проверяет риск потери изменений при закрытии вкладки, независимо от серверного сохранения. */
  hasPendingLocalWrites(): boolean {
    if (this.#mode.isReadOnly()) return false;
    if (
      this.#journalCaptureError !== null ||
      this.#journal?.hasPendingWrites() ||
      this.#draftTimer !== null ||
      this.#draftWriteTasks.size > 0 ||
      this.#draftWriteFailed
    )
      return true;

    return (
      this.#journal === null &&
      this.#storage.shapes.size > 0 &&
      this.hasUnsavedChanges()
    );
  }

  /**
   * Предлагает удалить невосстановимый черновик и заново открыть серверную сцену.
   * Возвращает false после отмены или перезагрузки: сохранение требует нового действия пользователя.
   */
  async resolveDraftRecovery(): Promise<boolean> {
    if (!this.#draftRecoveryError) return true;
    const accountId = this.#account.user()?.id;
    const mapId = this.#draftTargetMapId ?? this.#mapId;
    if (accountId === undefined || mapId === null) return false;
    const epoch = this.#epoch;
    const confirmed = await firstValueFrom(
      this.#modals
        .show<boolean>(
          ConfirmationModalComponent,
          {
            title: 'Не удалось восстановить черновик',
            subtitle:
              'Локальные изменения не удалось восстановить или они относятся к другой версии карты. Удалить этот черновик и открыть сохранённую на сервере карту? Несохранённые локальные изменения будут потеряны. Серверная карта останется без изменений.',
            agreeBtnText: 'Удалить черновик и открыть карту',
            rejectBtnText: 'Оставить черновик',
          },
          this.#destroyRef,
        )
        .pipe(take(1), defaultIfEmpty(false)),
    );
    if (confirmed !== true || epoch !== this.#epoch) return false;
    this.canEditViewport.set(false);
    if (this.#draftTimer) clearTimeout(this.#draftTimer);
    this.#draftTimer = null;
    await new SceneDraftRepository().discardMap(accountId, mapId);
    if (epoch !== this.#epoch) return false;
    const scene = await firstValueFrom(
      this.#http.get<MapSceneHeaderV4 & { revision: number }>(
        `/api/maps/${mapId}/scene`,
      ),
    );
    if (epoch !== this.#epoch) return false;
    if (!isMapSceneHeaderV4(scene)) throw new Error('Unsupported map format');
    await this.open(mapId, JSON.stringify(scene), scene.revision);
    this.changed();
    return false;
  }

  /**
   * Сохраняет изменения сцены в указанную карту.
   *
   * @param id Идентификатор карты, в которую сохраняется сцена.
   * @param sourceMapId Идентификатор открытого оригинала при сохранении копии.
   */
  async save(id: number, sourceMapId?: number) {
    if (this.#saving) return;

    if (!(await this.resolveDraftRecovery())) return;
    if (
      sourceMapId !== undefined &&
      (this.#mapId !== sourceMapId || sourceMapId === id)
    ) {
      throw new Error('The source map changed before the copy was saved');
    }

    const accountId = this.#account.user()?.id;
    if (accountId === undefined) throw new Error('Sign in to save a map');

    this.#saving = true;
    this.#cancelViewportGeometry();
    this.canEditViewport.set(false);
    this.saveProgress.set(0);
    this.#saveFetchedCells.clear();

    try {
      if (!this.#journal) {
        const sourceCopy = sourceMapId !== undefined;
        this.#activateJournal(
          this.#header && !sourceCopy ? (this.#mapId ?? undefined) : undefined,
          this.#header && !sourceCopy ? this.revision : 0,
        );
        if (!this.#header || sourceCopy) this.#seedJournal();
      }

      if (this.#journalCaptureError) throw this.#journalCaptureError;
      this.#draftTargetMapId = id;

      const pending = await this.#commits.pending(accountId, id);
      if (pending) this.#preparedCommit = pending;
      await this.#writeDraft();
      if (pending) await this.#publishPrepared(pending);

      const journalCutSeq = await this.#journal?.flush();
      const sourceId = sourceMapId ?? null;
      const replaceScene =
        this.#header !== null && this.#viewportDetached && sourceId === null;
      const initial = this.#header === null || replaceScene;
      const bounds = this.#contentBounds();
      const previewMinLevel = mapOverviewLevel(bounds);
      const repairPreviews =
        !initial &&
        (this.#header?.previewContentVersion !== 3 ||
          this.#header.previewContentRevision === undefined ||
          this.#header.previewMinLevel !== previewMinLevel);
      if (repairPreviews && this.#header)
        await this.#discover(this.#header.bounds, true);

      const prepared = await this.#preparePages(initial);
      const containers = this.#containerChanges().filter(
        (item) => !replaceScene || !item.deleted,
      );
      if (
        !initial &&
        sourceId === null &&
        !prepared.uploads.length &&
        !containers.length &&
        !repairPreviews
      ) {
        this.saveProgress.set(100);
        return;
      }

      const containerBounds = replaceScene
        ? []
        : await this.#changedContainerBounds(containers);
      const images = await this.#preparePreviewTiles(
        this.#dirtyPreviewKeys(
          prepared.uploads,
          prepared.oldBounds,
          containerBounds,
          repairPreviews
            ? [...this.#pages.values()].map((page) => page.bounds)
            : [],
        ),
        initial || repairPreviews,
        previewMinLevel,
      );
      const previewContentRevision =
        sourceId !== null
          ? 1
          : !replaceScene &&
              !repairPreviews &&
              this.#header?.previewContentVersion === 3 &&
              this.#header.previewContentRevision !== undefined
            ? this.#header.previewContentRevision
            : this.revision + 1;

      const commit: PreparedSceneCommit = {
        version: 1,
        accountId,
        mapId: id,
        idempotencyKey: crypto.randomUUID(),
        expectedRevision:
          sourceId !== null || this.#header === null ? 0 : this.revision,
        ...(replaceScene ? { replaceScene: true } : {}),
        ...(sourceId !== null
          ? { sourceMapId: sourceId, sourceRevision: this.revision }
          : {}),
        header: {
          ...(this.#header ?? createEmptyMapSceneHeader()),
          rootId: this.#storage.nodesRoot().id,
          bounds: this.#contentBounds(),
          previewMinLevel,
          bootstrap: [],
          previewContentVersion: 3,
          previewContentRevision,
        },
        pages: prepared.uploads,
        tiles: images.map((tile) => ({
          kind: 'tile',
          level: tile.level,
          x: tile.x,
          y: tile.y,
          png: tile.data,
        })),
        containers,
        records: structuredClone(this.#records()),
        removedIds: [...this.#storage.deletedShapeIds],
        ...(journalCutSeq !== undefined ? { journalCutSeq } : {}),
      };

      await this.#commits.prepare(commit);
      this.#preparedCommit = commit;
      await this.#publishPrepared(commit);
    } finally {
      this.#saveFetchedCells.clear();

      this.#saving = false;
      this.canEditViewport.set(this.ready(this.#coords.worldViewport));
      this.#saveDraft();
    }
  }

  /**
   * Публикует подготовленный коммит и синхронизирует локальное состояние сцены.
   *
   * После ответа сервера обновляет базовые страницы, тайлы, ревизию и черновик.
   */
  async #publishPrepared(commit: PreparedSceneCommit) {
    const replacesScene = this.#header?.rootId !== commit.header.rootId;
    const { scene: saved, serverCommitId } = await this.#commits.publish(
      commit,
      (value) => this.saveProgress.set(value),
    );
    if (this.#journal && commit.journalCutSeq !== undefined) {
      await this.#journal.bindMap(commit.mapId);
      await this.#journal.acknowledge({
        serverCommitId,
        expectedRevision: commit.expectedRevision,
        publishedRevision: saved.revision,
        cutSeq: commit.journalCutSeq,
      });
    }

    this.#epoch += 1;
    this.#viewportCancelled.next();
    this.#cancelViewportGeometry();
    this.#viewportCoverage.clear();
    this.#discovering.clear();
    this.#discoveringAreas.clear();
    this.#pageImports.clear();
    this.#parentRequests.clear();
    this.#restoringAreas.clear();
    this.loading.set(false);

    if (commit.replaceScene) {
      this.#pages.clear();
      this.#partialPages.clear();
      this.#pageIds.clear();
      this.#loaded.clear();
      this.#clean.clear();
      this.#dirtyPages.clear();
      this.#baselineRecords.clear();
      this.#baselineContainers.clear();
      this.#knownContainers.clear();
      this.#pageBodies.clear();
      for (const tile of this.#tiles.values())
        if (tile.url) URL.revokeObjectURL(tile.url);
      this.#tiles.clear();
    }

    if (this.#tileRequestTimer) clearTimeout(this.#tileRequestTimer);
    this.#tileRequestTimer = null;
    this.#tileRequestSignature = '';

    this.#tilePending.clear();
    this.#tileMissing.clear();
    this.#tileFailed.clear();

    if (this.#mapId !== commit.mapId && commit.sourceMapId !== this.#mapId)
      this.#pageBodies.clear();
    this.revision = saved.revision;
    this.#mapId = commit.mapId;
    this.#remoteSceneEmpty =
      saved.isEmpty ??
      ((this.#remoteSceneEmpty || replacesScene) &&
        commit.records.length === 0 &&
        commit.pages.every((page) => page.deleted));
    this.#viewportDetached = false;
    this.#header = saved;
    this.#forceDetails = false;

    for (const [key, tile] of this.#tiles)
      if (!this.#validPreviewTile(tile.version)) {
        if (tile.url) URL.revokeObjectURL(tile.url);
        this.#tiles.delete(key);
      }

    this.#tileBlocks.clear();
    this.#tileBlockPending.clear();
    this.#tileBlockFailed.clear();
    this.#tilePackPending.clear();
    this.#tilePackFailed.clear();
    this.#availableTiles.clear();
    this.#draftTargetMapId = null;

    this.sceneMapId.set(commit.mapId);
    this.sceneRevision.set(saved.revision);
    this.#storage.sceneBounds = saved.bounds;

    if (
      (commit.expectedRevision === 0 && commit.sourceMapId === undefined) ||
      commit.replaceScene
    ) {
      this.#allGeometryResident = true;
      this.#covered = [
        {
          x: -mapWorldHalfSize,
          y: -mapWorldHalfSize,
          width: mapWorldHalfSize * 2,
          height: mapWorldHalfSize * 2,
        },
      ];
    }

    for (const upload of commit.pages) {
      const key = pageKey(upload);
      for (const id of this.#pageIds.get(key) ?? [])
        this.#baselineRecords.delete(id);
      this.#pages.delete(key);
      this.#loaded.delete(key);
      this.#partialPages.delete(key);
      this.#pageIds.delete(key);
      this.#clean.delete(key);
      this.#dirtyPages.delete(key);

      if (upload.deleted) {
        this.#pageBodies.delete(key);
        continue;
      }
      this.#pageBodies.put(key, upload.body);
      const records: SerializedChunkShape[] = JSON.parse(upload.body);
      const ids = new Set(records.map((record) => record.shape.id));
      this.#pages.set(key, {
        cellX: upload.cellX,
        cellY: upload.cellY,
        pageId: upload.pageId,
        bounds: {
          x: upload.minX,
          y: upload.minY,
          width: upload.maxX - upload.minX,
          height: upload.maxY - upload.minY,
        },
      });
      this.#pageIds.set(key, ids);
      this.#loaded.add(key);
      this.#clean.set(key, this.#recordsSignature(records));

      for (const record of records)
        this.#baselineRecords.set(record.shape.id, structuredClone(record));
    }

    for (const id of commit.removedIds)
      this.#storage.deletedShapeIds.delete(id);

    for (const container of commit.containers) {
      if (container.deleted) {
        this.#knownContainers.delete(container.id);
        this.#baselineContainers.delete(container.id);
      } else {
        this.#knownContainers.add(container.id);
        this.#baselineContainers.set(container.id, container);
      }
    }

    for (const tile of commit.tiles) {
      const key = tileKey(tile.level, tile.x, tile.y);
      const previous = this.#tiles.get(key);
      if (previous?.url) URL.revokeObjectURL(previous.url);
      this.#tiles.delete(key);
      this.#tileMissing.delete(key);
      if (
        !intersectsBounds(
          mapPreviewBounds(tile.level, tile.x, tile.y),
          this.#coords.worldViewport,
        )
      )
        continue;
      const url = URL.createObjectURL(tile.png);
      const image = new Image();
      image.src = url;
      try {
        await image.decode();
      } catch (error) {
        URL.revokeObjectURL(url);
        throw error;
      }
      this.#tiles.set(key, {
        image,
        url,
        created: performance.now(),
        version: saved.revision,
      });
      this.#pruneTiles();
    }

    this.#storage.persistRemoteDraft = () => this.#saveDraft();
    this.#preparedCommit = null;
    this.#recoveryBaseRevision = null;
    await this.#writeDraft();

    await this.#commits.acknowledge(commit);
    this.saveProgress.set(100);
    this.changed();
  }

  /** Добавляет исходные фигуры в журнал при начале локального черновика. */
  #seedJournal() {
    const journal = this.#journal;
    if (!journal) return;
    const current = JSON.parse(this.#storage.exportSnapshot()) as {
      version: number;
      shapes: unknown[];
      nodes: { children: unknown[] };
    };
    const empty = JSON.stringify({
      ...current,
      shapes: [],
      nodes: { ...current.nodes, children: [] },
    });
    const bounds = new Map(
      [...this.#storage.shapes].map(([shapeId, shape]) => [
        shapeId,
        { ...shape.getBounds() },
      ]),
    );
    const mutation = createSceneMutation(
      empty,
      JSON.stringify(current),
      new Map(),
      bounds,
    );
    journal.capture(mutation, 'redo');
  }

  /** Ищет фигуры сцены по тексту в пределах загруженных данных. */
  searchObjects(
    bounds: WorldBounds,
    kind: string,
    query: string,
    scope: 'viewport' | 'map',
    cursor?: string,
  ) {
    const mapId = this.#mapId;
    if (mapId === null || !this.#hasRemoteContent())
      return Promise.resolve<SceneObjectPage>({
        items: [],
        nextCursor: null,
        complete: true,
      });
    return firstValueFrom(
      this.#http.get<SceneObjectPage>(`/api/maps/${mapId}/objects`, {
        params: {
          ...bounds,
          revision: this.revision,
          limit: 100,
          scope,
          ...(kind ? { kind } : {}),
          ...(query ? { query } : {}),
          ...(cursor ? { cursor } : {}),
        },
      }),
    );
  }

  /** Загружает описание страниц сцены для указанной области мира. */
  async #discover(area: WorldBounds, withBodies = false) {
    const id = this.#mapId;
    if (id === null) return;

    const x = Math.max(-mapWorldHalfSize, area.x);
    const y = Math.max(-mapWorldHalfSize, area.y);
    const right = Math.min(mapWorldHalfSize, area.x + area.width);
    const bottom = Math.min(mapWorldHalfSize, area.y + area.height);
    if (right <= x || bottom <= y) return;

    area = { x, y, width: right - x, height: bottom - y };
    const maxSide = mapChunkSize * WORKSHOP_STREAMING.discoverySideCells;
    if (area.width > maxSide || area.height > maxSide) {
      const epoch = this.#epoch;
      for (let top = y; top < bottom; top += maxSide) {
        for (let left = x; left < right; left += maxSide) {
          if (epoch !== this.#epoch) return;
          await this.#discover(
            {
              x: left,
              y: top,
              width: Math.min(maxSide, right - left),
              height: Math.min(maxSide, bottom - top),
            },
            withBodies,
          );
        }
      }
      return;
    }
    const signature = `${withBodies}:${JSON.stringify(area)}`;
    const pending = this.#discovering.get(signature);
    if (pending) return pending;
    for (const [key, bounds] of this.#discoveringAreas)
      if (key.startsWith(`${withBodies}:`) && contains(bounds, area))
        return this.#discovering.get(key);

    const request = (async () => {
      const epoch = this.#epoch;
      let cursor: string | null = null;
      const cursors = new Set<string>();

      try {
        do {
          // Ссылки на тела удерживаются до импорта ответа, даже если LRU-кэш
          // успеет вытеснить страницу во время движения камеры.
          const cachedBodies = new Map<string, string>();
          if (withBodies && this.#supportsCachedPages) {
            for (const [key, page] of this.#pages) {
              if (!intersectsBounds(page.bounds, area)) continue;
              const body = this.#pageBodies.get(key);
              if (body === undefined) continue;
              cachedBodies.set(key, body);
              if (cachedBodies.size >= WORKSHOP_STREAMING.cachedPagesPerRequest)
                break;
            }
          }
          let params = new HttpParams({
            fromObject: {
              x: area.x,
              y: area.y,
              width: area.width,
              height: area.height,
              revision: this.revision,
              limit: withBodies ? 24 : 100,
            },
          });
          if (withBodies) params = params.set('includeBody', 'true');
          if (cachedBodies.size)
            params = params.set(
              'cachedPages',
              [...cachedBodies.keys()].join(','),
            );
          if (cursor !== null) params = params.set('cursor', cursor);

          const result: PageResponse | null = await firstValueFrom(
            this.#http
              .get<PageResponse>(`/api/maps/${id}/chunks`, { params })
              .pipe(takeUntil(this.#viewportCancelled)),
            { defaultValue: null },
          );
          if (result === null) return;
          if (epoch !== this.#epoch) return;

          for (const page of result.items) {
            if (epoch !== this.#epoch) return;
            const { body, ...descriptor } = page;
            const key = pageKey(descriptor);
            this.#pages.set(key, descriptor);
            if (
              withBodies &&
              (!this.#loaded.has(key) || this.#partialPages.has(key))
            ) {
              const pageBody = body ?? cachedBodies.get(key);
              if (typeof pageBody !== 'string')
                throw new Error('Map page body is missing');
              await this.#importPageBody(key, pageBody, epoch);
            }
          }

          if (epoch !== this.#epoch) return;
          cursor = result.nextCursor;
          if (cursor) {
            if (cursors.has(cursor)) {
              throw new Error(
                'Сервер повторил страницу данных карты. Повторите сохранение.',
              );
            }
            cursors.add(cursor);
          }
        } while (cursor);
        this.#covered.push(area);
        if (this.#covered.length > WORKSHOP_STREAMING.coveredAreas)
          this.#covered.shift();
        this.changed();
      } catch (error) {
        if (epoch === this.#epoch)
          this.error.set(
            'Не удалось загрузить область карты. Приблизьте её или повторите загрузку.',
          );
        if (error instanceof HttpErrorResponse) {
          const response: unknown = error.error;
          const details =
            response !== null &&
            typeof response === 'object' &&
            'message' in response &&
            typeof response.message === 'string'
              ? response.message
              : error.message;
          throw new Error(
            `Не удалось загрузить данные карты (${error.status}): ${details}`,
          );
        }
        throw error;
      } finally {
        if (epoch === this.#epoch) {
          this.#discovering.delete(signature);
          this.#discoveringAreas.delete(signature);
          this.loading.set(
            [...this.#discovering.keys()].some((key) =>
              key.startsWith('true:'),
            ),
          );
        }
      }
    })();
    this.#discovering.set(signature, request);
    this.#discoveringAreas.set(signature, area);
    if (withBodies) this.loading.set(true);
    return request;
  }

  /** Загружает недостающие контейнеры, необходимые для указанных узлов. */
  async #ensureParents(parentIds: string[], overwrite = false) {
    const epoch = this.#epoch;
    for (const parentId of parentIds) {
      if (epoch !== this.#epoch) return;
      if (
        this.#baselineContainers.has(parentId) &&
        this.#storage.nodes.has(parentId)
      )
        continue;
      const pending = this.#parentRequests.get(parentId);
      if (pending) {
        await pending;
        continue;
      }
      const request = this.#loadParentPath(parentId, overwrite).finally(() => {
        if (this.#parentRequests.get(parentId) === request)
          this.#parentRequests.delete(parentId);
      });
      this.#parentRequests.set(parentId, request);
      await request;
    }
  }

  /** Объединяет параллельные обращения разных страниц к одному родителю. */
  async #loadParentPath(parentId: string, overwrite: boolean) {
    const id = this.#mapId;
    if (id === null) return;

    const epoch = this.#epoch;
    const path = await firstValueFrom(
      this.#http
        .get<
          ContainerRecord[]
        >(`/api/maps/${id}/containers/${encodeURIComponent(parentId)}`, { params: { revision: this.revision } })
        .pipe(takeUntil(this.#viewportCancelled)),
      { defaultValue: null },
    );
    if (path === null || epoch !== this.#epoch) return;

    this.#storage.importSceneContainers(path, overwrite);
    for (const item of path) {
      this.#knownContainers.add(item.id);
      this.#baselineContainers.set(item.id, {
        ...item,
        parentId: item.parentId ?? undefined,
        kind: item.kind === 'layer' ? 'layer' : 'group',
      });
    }
  }

  /** Планирует обзор с запасом за экраном, не ожидая остановки панорамирования. */
  #scheduleViewportTiles(viewport: WorldBounds) {
    if (!this.#hasRemoteContent() || this.#allGeometryResident) return;
    if (this.revision === 0) return;
    const level = this.#viewportPreviewLevel(viewport);
    const size = mapChunkSize * 2 ** level;
    const bounds = this.#previewLoadingBounds(viewport, level);
    const signature =
      `${level}:${Math.floor(bounds.x / size)}:${Math.floor(bounds.y / size)}:` +
      `${Math.ceil((bounds.x + bounds.width) / size)}:${Math.ceil((bounds.y + bounds.height) / size)}`;
    if (signature === this.#tileRequestSignature) return;
    const levelChanged =
      this.#tileRequestLevel !== null && level !== this.#tileRequestLevel;
    if (levelChanged)
      this.#tileLevelIdleUntil =
        performance.now() + WORKSHOP_RENDERING.cameraIdleMs;
    this.#tileRequestLevel = level;
    this.#tileRequestSignature = signature;
    if (this.#tileRequestTimer) clearTimeout(this.#tileRequestTimer);
    this.#tileRequestTimer = setTimeout(
      () => {
        this.#tileRequestTimer = null;
        this.#requestViewportTiles(this.#coords.worldViewport);
      },
      Math.max(0, this.#tileLevelIdleUntil - performance.now()),
    );
  }

  /** Расширяет запрос обзора на соседние тайлы; уровень детализации выбирается по экрану. */
  #previewLoadingBounds(viewport: WorldBounds, level: number): WorldBounds {
    const margin =
      mapChunkSize * 2 ** level * WORKSHOP_RENDERING.previewPrefetchTiles;

    return {
      x: viewport.x - margin,
      y: viewport.y - margin,
      width: viewport.width + margin * 2,
      height: viewport.height + margin * 2,
    };
  }

  /** Запрашивает недостающие тайлы и ограничивает параллельные обращения. */
  #requestViewportTiles(viewport: WorldBounds) {
    if (!this.#hasRemoteContent() || this.#allGeometryResident) return;
    if (this.#tileRequestTimer || !this.#tileRequestSignature) return;
    if (this.revision === 0) return;

    const level = this.#viewportPreviewLevel(viewport);
    const size = mapChunkSize * 2 ** level;
    const bounds = this.#previewLoadingBounds(viewport, level);
    const wanted: { x: number; y: number }[] = [];
    for (
      let y = Math.max(-mapWorldHalfSize / size, Math.floor(bounds.y / size));
      y <
      Math.min(
        mapWorldHalfSize / size,
        Math.ceil((bounds.y + bounds.height) / size),
      );
      y++
    )
      for (
        let x = Math.max(-mapWorldHalfSize / size, Math.floor(bounds.x / size));
        x <
        Math.min(
          mapWorldHalfSize / size,
          Math.ceil((bounds.x + bounds.width) / size),
        );
        x++
      ) {
        if (
          this.#header &&
          !intersectsBounds(mapPreviewBounds(level, x, y), this.#header.bounds)
        )
          continue;
        wanted.push({ x, y });
      }

    // Видимые пакеты получают сетевые слоты раньше предзагрузки соседних участков.
    wanted.sort((a, b) => {
      const aVisible = intersectsBounds(
        mapPreviewBounds(level, a.x, a.y),
        viewport,
      );
      const bVisible = intersectsBounds(
        mapPreviewBounds(level, b.x, b.y),
        viewport,
      );
      return Number(bVisible) - Number(aVisible);
    });

    const packs = new Map<string, { x: number; y: number; mask: number }>();
    for (const { x, y } of wanted) {
      const tile = tileKey(level, x, y);
      if (this.#tiles.has(tile) || this.#tileMissing.has(tile)) continue;
      const packX = Math.floor(x / 2) * 2,
        packY = Math.floor(y / 2) * 2;
      const key = tileKey(level, packX, packY);
      const current = packs.get(key);
      const mask = 1 << ((y - packY) * 2 + x - packX);
      packs.set(key, { x: packX, y: packY, mask: (current?.mask ?? 0) | mask });
    }

    for (const [key, pack] of packs) {
      if (this.#tilePackPending.size >= 2) break;
      if (this.#tilePackPending.has(key) || this.#tilePackFailed.has(key))
        continue;
      void this.#fetchTilePack(level, pack.x, pack.y, pack.mask);
    }
  }

  /** Загружает стартовые тайлы превью, включённые в заголовок сцены. */
  async #loadBootstrapTiles(tiles: readonly MapPreviewDescriptor[]) {
    const epoch = this.#epoch;
    const packs = new Map<
      string,
      { level: number; x: number; y: number; mask: number }
    >();
    for (const tile of tiles) {
      const x = Math.floor(tile.x / 2) * 2,
        y = Math.floor(tile.y / 2) * 2;
      const key = tileKey(tile.level, x, y);
      const current = packs.get(key);
      const mask = 1 << ((tile.y - y) * 2 + tile.x - x);
      packs.set(key, {
        level: tile.level,
        x,
        y,
        mask: (current?.mask ?? 0) | mask,
      });
    }
    const entries = [...packs.values()];
    for (let index = 0; index < entries.length; index += 2) {
      if (epoch !== this.#epoch || !this.#hasRemoteContent()) return;
      await Promise.all(
        entries
          .slice(index, index + 2)
          .map((pack) =>
            this.#fetchTilePack(pack.level, pack.x, pack.y, pack.mask),
          ),
      );
    }
  }

  /** Загружает пакет тайлов и обновляет кэш доступных превью. */
  async #fetchTilePack(
    level: number,
    x: number,
    y: number,
    mask: number,
  ): Promise<void> {
    const mapId = this.#mapId;
    if (mapId === null || this.revision === 0 || !this.#hasRemoteContent())
      return;

    const key = tileKey(level, x, y);
    const pending = this.#tilePackPending.get(key);
    if (pending) return pending;

    const epoch = this.#epoch,
      revision = this.revision;
    const request = (async () => {
      const decoded: { key: string; tile: TileImage }[] = [];

      try {
        const bytes = await firstValueFrom(
          this.#http
            .get(`/api/maps/${mapId}/tile-packs/${level}/${x}/${y}`, {
              responseType: 'arraybuffer',
              params: { revision, mask },
            })
            .pipe(takeUntil(this.#viewportCancelled)),
          { defaultValue: null },
        );
        if (bytes === null) return;
        if (epoch !== this.#epoch || revision !== this.revision) return;

        if (bytes.byteLength < 4) throw new Error('Invalid tile pack');
        const view = new DataView(bytes);
        const count = view.getUint32(0, true);
        if (count > 4) throw new Error('Invalid tile pack');

        const received = new Set<string>();
        const unavailable = new Set<string>();
        let offset = 4;

        for (let index = 0; index < count; index++) {
          if (offset + 16 > bytes.byteLength)
            throw new Error('Invalid tile pack');
          const tileX = view.getInt32(offset, true),
            tileY = view.getInt32(offset + 4, true);
          const version = view.getUint32(offset + 8, true),
            length = view.getUint32(offset + 12, true);
          offset += 16;
          const tileId = tileKey(level, tileX, tileY);
          if (
            tileX < x ||
            tileX >= x + 2 ||
            tileY < y ||
            tileY >= y + 2 ||
            !(mask & (1 << ((tileY - y) * 2 + tileX - x))) ||
            received.has(tileId) ||
            length > 350_000 ||
            offset + length > bytes.byteLength
          )
            throw new Error('Invalid tile pack');
          received.add(tileId);
          if (!this.#validPreviewTile(version)) unavailable.add(tileId);
          else if (!this.#tiles.has(tileId)) {
            const url = URL.createObjectURL(
              new Blob([bytes.slice(offset, offset + length)], {
                type: 'image/png',
              }),
            );
            const image = new Image();
            image.src = url;

            try {
              await image.decode();
            } catch {
              URL.revokeObjectURL(url);
              throw new Error('Invalid preview image');
            }
            decoded.push({
              key: tileId,
              tile: {
                image: this.#transparentPreviewBackground(image),
                url,
                created: performance.now(),
                version,
              },
            });
          }

          offset += length;
        }

        if (offset !== bytes.byteLength) throw new Error('Invalid tile pack');
        if (epoch !== this.#epoch || revision !== this.revision) return;

        for (const item of decoded) {
          if (this.#tiles.has(item.key)) {
            if (item.tile.url) URL.revokeObjectURL(item.tile.url);
            continue;
          }
          this.#tiles.set(item.key, item.tile);
          this.#availableTiles.set(item.key, item.tile.version);
        }

        for (const tileId of unavailable) this.#tileMissing.add(tileId);

        for (let dy = 0; dy < 2; dy++)
          for (let dx = 0; dx < 2; dx++) {
            if (!(mask & (1 << (dy * 2 + dx)))) continue;
            const tileId = tileKey(level, x + dx, y + dy);
            if (!received.has(tileId)) this.#tileMissing.add(tileId);
          }

        decoded.length = 0;
        this.#pruneTiles();
        this.previewChanged();
      } catch {
        if (epoch === this.#epoch && revision === this.revision) {
          this.#tilePackFailed.add(key);
          this.error.set('Не удалось загрузить обзорные тайлы карты.');
        }
      } finally {
        for (const item of decoded)
          if (item.tile.url) URL.revokeObjectURL(item.tile.url);

        if (epoch === this.#epoch && revision === this.revision) {
          this.#tilePackPending.delete(key);
          this.#requestViewportTiles(this.#coords.worldViewport);
        }
      }
    })();
    this.#tilePackPending.set(key, request);
    return request;
  }

  /** Выбирает уровень тайлов, подходящий текущему масштабу и области. */
  #viewportPreviewLevel(viewport: WorldBounds) {
    const projected = Math.max(this.#coords.zoom, 0.000_001) * mapChunkSize;
    let level = Math.min(
      mapPreviewMaxLevel,
      Math.max(
        this.#header?.previewMinLevel ?? 0,
        Math.ceil(Math.log2(128 / projected)),
      ),
    );
    while (level < mapPreviewMaxLevel) {
      const size = mapChunkSize * 2 ** level;
      const count =
        (Math.ceil((viewport.x + viewport.width) / size) -
          Math.floor(viewport.x / size)) *
        (Math.ceil((viewport.y + viewport.height) / size) -
          Math.floor(viewport.y / size));
      if (count <= 16) break;
      level += 1;
    }
    return level;
  }

  /** Проверяет, соответствует ли версия тайла открытой сцене. */
  #validPreviewTile(version: number) {
    return (
      this.#header?.previewContentVersion !== 3 ||
      version >= (this.#header.previewContentRevision ?? 0)
    );
  }

  /** Загружает блок тайлов, содержащий обзорный тайл заданного уровня. */
  async #loadTileBlock(level: number, x: number, y: number) {
    const mapId = this.#mapId;
    if (mapId === null) return;

    const blockKey = tileKey(level, x, y);
    const epoch = this.#epoch,
      revision = this.revision;
    const request = (async () => {
      try {
        const tiles = await firstValueFrom(
          this.#http
            .get<MapPreviewDescriptor[]>(`/api/maps/${mapId}/tiles`, {
              params: { level, x, y, revision },
            })
            .pipe(takeUntil(this.#viewportCancelled)),
          { defaultValue: null },
        );
        if (tiles === null) return;
        if (epoch !== this.#epoch || revision !== this.revision) return;

        for (const tile of tiles)
          if (this.#validPreviewTile(tile.version))
            this.#availableTiles.set(
              tileKey(tile.level, tile.x, tile.y),
              tile.version,
            );

        this.#tileBlocks.add(blockKey);
      } catch {
        if (epoch === this.#epoch && revision === this.revision) {
          this.#tileBlockFailed.add(blockKey);
          this.error.set('Не удалось загрузить список обзорных тайлов карты.');
        }
      } finally {
        if (epoch === this.#epoch && revision === this.revision) {
          this.#tileBlockPending.delete(blockKey);
          this.#requestViewportTiles(this.#coords.worldViewport);
        }
      }
    })();
    this.#tileBlockPending.set(blockKey, request);
    return request;
  }

  /** Загружает один обзорный тайл с защитой от повторных запросов. */
  async #fetchTile(
    level: number,
    x: number,
    y: number,
    knownVersion?: number,
  ): Promise<TileImage | null> {
    if (this.revision === 0) return null;

    const key = tileKey(level, x, y);
    const tileVersion = knownVersion ?? this.#availableTiles.get(key) ?? 0;
    if (!this.#validPreviewTile(tileVersion)) return null;
    if (this.#tiles.has(key)) return this.#tiles.get(key) ?? null;
    if (this.#tileMissing.has(key) || this.#mapId === null) return null;

    const pending = this.#tilePending.get(key);
    if (pending) return pending;

    const epoch = this.#epoch,
      revision = this.revision;
    const request = (async () => {
      try {
        const blob = await firstValueFrom(
          this.#http
            .get(`/api/maps/${this.#mapId}/tiles/${level}/${x}/${y}`, {
              responseType: 'blob',
              params: { revision },
            })
            .pipe(takeUntil(this.#viewportCancelled)),
          { defaultValue: null },
        );
        if (blob === null) return null;
        if (epoch !== this.#epoch || revision !== this.revision) return null;

        const url = URL.createObjectURL(blob);
        const image = new Image();
        image.src = url;

        try {
          await image.decode();
        } catch {
          URL.revokeObjectURL(url);
          throw new Error('Invalid preview image');
        }

        if (epoch !== this.#epoch || revision !== this.revision) {
          URL.revokeObjectURL(url);
          return null;
        }

        const tile: TileImage = {
          image: this.#transparentPreviewBackground(image),
          url,
          created: performance.now(),
          version: tileVersion,
        };
        this.#tiles.set(key, tile);
        this.previewChanged();
        this.#pruneTiles();

        return tile;
      } catch (error) {
        if (epoch === this.#epoch && revision === this.revision) {
          this.#tileMissing.add(key);
          if (!(error instanceof HttpErrorResponse && error.status === 404)) {
            this.#tileFailed.add(key);
            this.error.set('Не удалось загрузить обзор карты.');
          }
        }
        return null;
      } finally {
        if (epoch === this.#epoch && revision === this.revision) {
          this.#tilePending.delete(key);
          this.#requestViewportTiles(this.#coords.worldViewport);
        }
      }
    })();
    this.#tilePending.set(key, request);
    return request;
  }

  /** Создаёт прозрачную подложку для тайла без опубликованного изображения. */
  #transparentPreviewBackground(
    image: HTMLImageElement,
  ): HTMLImageElement | HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return image;

    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
    for (let index = 3; index < pixels.data.length; index += 4)
      if (pixels.data[index] < 255) return image;

    ctx.fillStyle = canvasColor('--workshop-map-bg-color');
    ctx.fillRect(0, 0, 1, 1);
    const background = ctx.getImageData(0, 0, 1, 1).data;
    let removed = false;

    for (let index = 0; index < pixels.data.length; index += 4) {
      if (
        pixels.data[index + 3] !== 255 ||
        pixels.data[index] !== background[0] ||
        pixels.data[index + 1] !== background[1] ||
        pixels.data[index + 2] !== background[2]
      )
        continue;
      pixels.data[index + 3] = 0;
      removed = true;
    }
    if (!removed) return image;
    ctx.putImageData(pixels, 0, 0);
    return canvas;
  }

  /** Проверяет наличие тайла в опубликованном превью карты. */
  async #hasSavedTile(level: number, x: number, y: number) {
    if (this.revision === 0) return false;
    const key = tileKey(level, x, y);
    if (this.#tiles.has(key) || this.#availableTiles.has(key)) return true;
    if (this.#tileMissing.has(key)) return false;
    const blockX = Math.floor(x / 8) * 8,
      blockY = Math.floor(y / 8) * 8;
    const blockKey = tileKey(level, blockX, blockY);
    if (!this.#tileBlocks.has(blockKey) && !this.#tileBlockFailed.has(blockKey))
      await (this.#tileBlockPending.get(blockKey) ??
        this.#loadTileBlock(level, blockX, blockY));
    if (this.#tileBlockFailed.has(blockKey))
      throw new Error('Не удалось проверить обзорные тайлы карты');
    return this.#availableTiles.has(key);
  }

  /** Удаляет из кэша самые старые тайлы при превышении его лимита. */
  #pruneTiles() {
    if (this.#tiles.size <= this.#maxTiles) return;
    const viewport = this.#coords.worldViewport;
    for (const [key, tile] of this.#tiles) {
      if (this.#tiles.size <= this.#maxTiles) break;
      const [level, x, y] = key.split(':').map(Number);
      if (intersectsBounds(mapPreviewBounds(level, x, y), viewport)) continue;
      if (tile.url) URL.revokeObjectURL(tile.url);
      this.#tiles.delete(key);
    }
  }

  /** Собирает сериализованные записи загруженных фигур текущей сцены. */
  #records() {
    const metadata = new Map<
      string,
      { node: SerializedNode; parentId: string; index: number }
    >();
    const visit = (node: SerializedNode) =>
      node.children.forEach((child, index) => {
        if (child.type === NodesTypes.SHAPE)
          metadata.set(child.shapeId, {
            node: child,
            parentId: node.id,
            index,
          });
        else visit(child);
      });

    visit(this.#storage.exportNodes());

    return this.#storage.exportShapes().flatMap((shape) => {
      const node = metadata.get(shape.id);
      if (!node) return [];

      const bounds = this.#storage.shapes.get(shape.id)?.getBounds();
      return [
        {
          shape,
          node: node.node as Extract<SerializedNode, { type: 'shape' }>,
          parentId: node.parentId,
          index: node.index,
          ...(bounds
            ? {
                bounds: {
                  ...bounds,
                  width: Math.max(1, bounds.width),
                  height: Math.max(1, bounds.height),
                },
              }
            : {}),
        },
      ];
    });
  }

  /** Строит контрольную подпись выбранных фигур для сравнения страниц. */
  #signature(ids: ReadonlySet<string>) {
    const shapes = this.#storage
      .exportShapes(ids)
      .map((shape) => ({ ...shape, selected: false }))
      .sort((a, b) => a.id.localeCompare(b.id));
    const nodes = [...this.#storage.nodes.values()]
      .filter(
        (node): node is ShapeNode =>
          node instanceof ShapeNode && ids.has(node.shape.id),
      )
      .map((node) => ({
        id: node.id,
        parent: node.parent?.id,
        visible: node.visible,
        locked: node.locked,
        zIndex: node.zIndex,
      }))
      .sort((a, b) => a.id.localeCompare(b.id));
    return JSON.stringify({ shapes, nodes });
  }

  /** Строит контрольную подпись сериализованных записей страницы. */
  #recordsSignature(records: readonly SerializedChunkShape[]) {
    const shapes = records
      .map((record) => ({ ...record.shape, selected: false }))
      .sort((a, b) => a.id.localeCompare(b.id));
    const nodes = records
      .map((record) => ({
        id: record.node.id,
        parent: record.parentId,
        visible: record.node.visible,
        locked: record.node.locked ?? false,
        zIndex: record.node.zIndex,
      }))
      .sort((a, b) => a.id.localeCompare(b.id));
    return JSON.stringify({ shapes, nodes });
  }

  /** Подготавливает страницы сцены из текущего локального состояния. */
  async #preparePages(initial: boolean) {
    const affectedCells = new Set<string>();

    if (!initial) {
      for (const [key, ids] of this.#pageIds)
        if (
          this.#loaded.has(key) &&
          this.#signature(ids) !== this.#clean.get(key)
        ) {
          const page = this.#pages.get(key);
          if (page) affectedCells.add(cellKey(page.cellX, page.cellY));
        }
      for (const key of this.#dirtyPages) {
        affectedCells.add(key.substring(0, key.lastIndexOf(':')));
        const page = this.#pages.get(key);
        if (page) affectedCells.add(cellKey(page.cellX, page.cellY));
      }
    }

    const sourceById = new Map<string, string>();
    for (const [key, ids] of this.#pageIds)
      for (const id of ids) sourceById.set(id, key);

    for (const record of this.#records()) {
      const shape = this.#storage.shapes.get(record.shape.id);
      if (!shape) continue;
      const bounds = shape.getBounds();
      if (
        bounds.x < -mapWorldHalfSize ||
        bounds.y < -mapWorldHalfSize ||
        bounds.x + bounds.width > mapWorldHalfSize ||
        bounds.y + bounds.height > mapWorldHalfSize
      )
        throw new Error('Объект находится за пределами карты');

      const target = cellKey(mapCellOf(bounds.x), mapCellOf(bounds.y));
      const source = sourceById.get(shape.id);
      if (initial || !source || !source.startsWith(`${target}:`)) {
        affectedCells.add(target);
        if (source)
          affectedCells.add(source.substring(0, source.lastIndexOf(':')));
      }
    }

    if (!initial) {
      await this.#ensureCellsGeometry(affectedCells);
    }

    const groups = new Map<
      string,
      { records: SerializedChunkShape[]; bounds: WorldBounds }
    >();
    for (const record of this.#records()) {
      const shape = this.#storage.shapes.get(record.shape.id);
      if (!shape) continue;
      const bounds = shape.getBounds();
      const cell = cellKey(mapCellOf(bounds.x), mapCellOf(bounds.y));
      if (!affectedCells.has(cell)) continue;
      const group = groups.get(cell) ?? { records: [], bounds: { ...bounds } };
      group.records.push(record);
      group.bounds = unionBounds(group.bounds, bounds);
      groups.set(cell, group);
    }

    const uploads: PageUpload[] = [];
    const affected = new Set<string>();
    const oldBounds = new Map<string, WorldBounds>();
    for (const [key, page] of initial ? [] : this.#pages)
      if (affectedCells.has(cellKey(page.cellX, page.cellY))) {
        affected.add(key);
        oldBounds.set(key, page.bounds);
      }

    for (const [cell, group] of groups) {
      const [cellX, cellY] = cell.split(':').map(Number);
      group.records.sort((a, b) => a.shape.id.localeCompare(b.shape.id));
      let pageId = 0,
        batch: SerializedChunkShape[] = [],
        batchLength = 2;
      const flush = () => {
        if (!batch.length) return;
        const bounds = batch
          .map((item) => this.#storage.shapes.get(item.shape.id)?.getBounds())
          .filter((item): item is WorldBounds => item !== undefined)
          .reduce(unionBounds);
        const body = JSON.stringify(batch);
        uploads.push({
          kind: 'page',
          cellX,
          cellY,
          pageId,
          minX: bounds.x,
          minY: bounds.y,
          maxX: bounds.x + Math.max(1, bounds.width),
          maxY: bounds.y + Math.max(1, bounds.height),
          body,
        });
        affected.add(pageKey({ cellX, cellY, pageId }));
        pageId += 1;
        batch = [];
        batchLength = 2;
      };

      for (const record of group.records) {
        const recordLength = utf8.encode(JSON.stringify(record)).byteLength;
        if (recordLength > 240_000)
          throw new Error('Объект слишком велик для одной страницы карты');

        if (
          batch.length >= 500 ||
          batchLength + recordLength + (batch.length ? 1 : 0) > 240_000
        )
          flush();

        batchLength += recordLength + (batch.length ? 1 : 0);
        batch.push(record);
      }
      flush();
    }

    const replacements = new Set(uploads.map(pageKey));
    for (const key of affected) {
      if (replacements.has(key)) continue;
      const page = this.#pages.get(key);
      if (!page) continue;
      uploads.push({
        kind: 'page',
        cellX: page.cellX,
        cellY: page.cellY,
        pageId: page.pageId,
        minX: page.bounds.x,
        minY: page.bounds.y,
        maxX: page.bounds.x + page.bounds.width,
        maxY: page.bounds.y + page.bounds.height,
        body: '[]',
        deleted: true,
      });
    }
    return { uploads, affected, oldBounds };
  }

  /** Вычисляет границы областей, затронутых изменением контейнеров. */
  async #changedContainerBounds(containers: SceneContainerChange[]) {
    const mapId = this.#mapId;
    if (mapId === null || !this.#header) return [];

    const bounds: WorldBounds[] = [];
    for (const container of containers) {
      const baseline = this.#baselineContainers.get(container.id);
      if (
        !baseline ||
        (!container.deleted &&
          baseline.visible === container.visible &&
          baseline.parentId === container.parentId &&
          baseline.orderKey === container.orderKey &&
          baseline.childIndex === container.childIndex)
      )
        continue;

      const coverage = await firstValueFrom(
        this.#http.get<{ bounds: WorldBounds | null }>(
          `/api/maps/${mapId}/containers/${encodeURIComponent(container.id)}/coverage`,
          { params: { revision: this.revision } },
        ),
      );

      if (coverage.bounds) bounds.push(coverage.bounds);
    }

    return bounds;
  }

  /** Находит тайлы превью, которые нужно перестроить после изменений сцены. */
  #dirtyPreviewKeys(
    uploads: PageUpload[],
    oldBounds: Map<string, WorldBounds>,
    containerBounds: WorldBounds[],
    repairBounds: WorldBounds[] = [],
  ) {
    const leaves = new Set<string>();

    const add = (bounds: WorldBounds) => {
      const left = mapCellOf(bounds.x),
        top = mapCellOf(bounds.y);
      const right = Math.ceil((bounds.x + bounds.width) / mapChunkSize) - 1;
      const bottom = Math.ceil((bounds.y + bounds.height) / mapChunkSize) - 1;
      if (
        (right - left + 1) * (bottom - top + 1) >
        SCENE_SAVE_LIMITS.previewLeafTiles
      )
        throw new Error('Слишком большая область изменения');

      for (let y = top; y <= bottom; y++)
        for (let x = left; x <= right; x++) {
          leaves.add(tileKey(0, x, y));
          if (leaves.size > SCENE_SAVE_LIMITS.previewLeafTiles)
            throw new Error(
              'Слишком много затронутых тайлов за одно сохранение',
            );
        }
    };

    for (const bounds of oldBounds.values()) add(bounds);
    for (const bounds of containerBounds) add(bounds);
    for (const bounds of repairBounds) add(bounds);
    for (const page of uploads)
      if (!page.deleted)
        add({
          x: page.minX,
          y: page.minY,
          width: page.maxX - page.minX,
          height: page.maxY - page.minY,
        });

    return leaves;
  }

  /**
   * Готовит только обзорные PNG и их родительские уровни.
   * При локальной правке обновляет затронутые участки сохранённого обзора;
   * детальные тайлы создаёт клиентский рендерер при приближении.
   */
  async #preparePreviewTiles(
    leaves: Set<string>,
    rebuildAllPreviews: boolean,
    minLevel: number,
  ) {
    const result: { level: number; x: number; y: number; data: Blob }[] = [];
    const prepared = new Map<string, Blob>();
    let totalBytes = 0;

    const dirtyByLevel = [leaves];
    for (let level = 0; level < mapPreviewMaxLevel; level++) {
      const next = new Set<string>();
      for (const key of dirtyByLevel[level]) {
        const [, x, y] = key.split(':').map(Number);
        next.add(tileKey(level + 1, Math.floor(x / 2), Math.floor(y / 2)));
      }
      dirtyByLevel.push(next);
    }

    if (
      dirtyByLevel
        .slice(minLevel)
        .reduce((count, level) => count + level.size, 0) >
      SCENE_SAVE_LIMITS.previewTiles
    ) {
      throw new Error('Слишком много тайлов превью за одно сохранение');
    }
    if (!rebuildAllPreviews)
      await this.#ensureCellsGeometry(
        new Set(
          [...leaves].map((key) => {
            const [, x, y] = key.split(':').map(Number);
            return cellKey(x, y);
          }),
        ),
      );

    const canvas = document.createElement('canvas');
    canvas.width = mapPreviewPixels;
    canvas.height = mapPreviewPixels;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');

    let processed = 0;
    for (let level = minLevel; level <= mapPreviewMaxLevel; level++) {
      for (const key of dirtyByLevel[level]) {
        const [, x, y] = key.split(':').map(Number);

        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, 256, 256);
        if (level === minLevel) {
          await this.#drawOverviewTile(
            ctx,
            level,
            x,
            y,
            leaves,
            rebuildAllPreviews,
          );
        } else {
          for (let cy = 0; cy < 2; cy++)
            for (let cx = 0; cx < 2; cx++) {
              const childX = x * 2 + cx,
                childY = y * 2 + cy;
              const dirty = prepared.get(tileKey(level - 1, childX, childY));
              if (dirty) {
                const image = await createImageBitmap(dirty);
                try {
                  ctx.drawImage(image, cx * 128, cy * 128, 128, 128);
                } finally {
                  image.close();
                }
              } else if (!rebuildAllPreviews) {
                const childKey = tileKey(level - 1, childX, childY);
                const image = (await this.#hasSavedTile(
                  level - 1,
                  childX,
                  childY,
                ))
                  ? (await this.#fetchTile(level - 1, childX, childY))?.image
                  : null;
                if (this.#tileFailed.has(childKey))
                  throw new Error('Could not load source preview tile');
                if (image) ctx.drawImage(image, cx * 128, cy * 128, 128, 128);
              }
            }
        }

        const data = await new Promise<Blob>((resolve, reject) =>
          canvas.toBlob(
            (blob) =>
              blob
                ? resolve(blob)
                : reject(new Error('Не удалось создать PNG превью карты')),
            'image/png',
          ),
        );

        if (data.size > 350_000)
          throw new Error('PNG превью тайла превысил лимит сохранения');
        totalBytes += data.size;
        if (totalBytes > 128 * 1024 * 1024)
          throw new Error('Превью карты превысило лимит сохранения');

        prepared.set(key, data);
        result.push({ level, x, y, data });
        if (++processed % 8 === 0)
          await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
    }
    return result;
  }

  /** Перерисовывает обзор целиком либо только изменённые ячейки поверх прежнего PNG. */
  async #drawOverviewTile(
    ctx: CanvasRenderingContext2D,
    level: number,
    x: number,
    y: number,
    leaves: ReadonlySet<string>,
    rebuild: boolean,
  ) {
    const bounds = mapPreviewBounds(level, x, y);
    if (!rebuild && level > 0) {
      const image = (await this.#hasSavedTile(level, x, y))
        ? (await this.#fetchTile(level, x, y))?.image
        : null;
      if (this.#tileFailed.has(tileKey(level, x, y)))
        throw new Error('Не удалось загрузить исходный обзор карты');
      if (image) ctx.drawImage(image, 0, 0, mapPreviewPixels, mapPreviewPixels);
    }

    const scale = mapPreviewPixels / bounds.width;
    ctx.setTransform(scale, 0, 0, scale, -bounds.x * scale, -bounds.y * scale);
    if (rebuild || level === 0) {
      await this.#readyGeometry(bounds);
      this.#drawScene(ctx, bounds);
      return;
    }

    for (const key of leaves) {
      const [, leafX, leafY] = key.split(':').map(Number);
      if (
        Math.floor(leafX / 2 ** level) !== x ||
        Math.floor(leafY / 2 ** level) !== y
      )
        continue;
      const area = mapPreviewBounds(0, leafX, leafY);
      await this.#readyGeometry(area);
      ctx.save();
      try {
        ctx.beginPath();
        ctx.rect(area.x, area.y, area.width, area.height);
        ctx.clip();
        ctx.clearRect(area.x, area.y, area.width, area.height);
        this.#drawScene(ctx, area);
      } finally {
        ctx.restore();
      }
    }
  }

  /** Импортирует страницу и игнорирует результат устаревшей загрузки. */
  #importPageBody(key: string, body: string, epoch: number): Promise<void> {
    if (
      (this.#loaded.has(key) && !this.#partialPages.has(key)) ||
      epoch !== this.#epoch
    )
      return Promise.resolve();
    const pending = this.#pageImports.get(key);
    if (pending) return pending;
    const request = this.#restorePageBody(key, body, epoch).finally(() => {
      if (this.#pageImports.get(key) === request) this.#pageImports.delete(key);
    });
    this.#pageImports.set(key, request);
    return request;
  }

  /** Восстанавливает выгруженные чистые страницы из ограниченного кэша до обращения к серверу. */
  #restoreKnownArea(area: WorldBounds): Promise<void> {
    const signature = JSON.stringify(area);
    const pending = this.#restoringAreas.get(signature);
    if (pending) return pending;
    const epoch = this.#epoch;
    const request = (async () => {
      let missing = false;
      for (const [key, page] of this.#pages) {
        if (epoch !== this.#epoch) return;
        if (
          (this.#loaded.has(key) && !this.#partialPages.has(key)) ||
          !intersectsBounds(page.bounds, area)
        )
          continue;
        const body = this.#pageBodies.get(key);
        if (body === undefined) missing = true;
        else await this.#importPageBody(key, body, epoch);
      }
      if (epoch !== this.#epoch) return;
      if (missing) await this.#discover(area, true);
    })().finally(() => {
      if (this.#restoringAreas.get(signature) === request)
        this.#restoringAreas.delete(signature);
      if (epoch === this.#epoch) this.changed();
    });
    this.#restoringAreas.set(signature, request);
    return request;
  }

  /** Импортирует одну уникальную страницу; серверный оригинал остаётся в кэше после выгрузки фигур. */
  async #restorePageBody(key: string, body: string, epoch: number) {
    if (
      (this.#loaded.has(key) && !this.#partialPages.has(key)) ||
      epoch !== this.#epoch
    )
      return;

    const data: unknown = JSON.parse(body);
    if (!isMapChunkBody(data)) throw new Error('Invalid page');

    await this.#ensureParents([
      ...new Set(data.map((record) => record.parentId)),
    ]);
    if (epoch !== this.#epoch) return;

    await this.#storage.importChunkData(
      data.filter(
        (record) =>
          !this.#storage.deletedShapeIds.has(record.shape['id'] as string),
      ),
      () => epoch === this.#epoch,
    );
    if (epoch !== this.#epoch) return;

    const ids = new Set(data.map((record) => record.shape['id'] as string));
    const records = data as unknown as SerializedChunkShape[];
    this.#pageIds.set(key, ids);
    this.#clean.set(key, this.#recordsSignature(records));
    for (const record of records)
      this.#baselineRecords.set(record.shape.id, structuredClone(record));

    this.#loaded.add(key);
    this.#partialPages.delete(key);
    this.#pageBodies.put(key, body);
  }

  /** Загружает геометрию всех частей, необходимых указанным ячейкам. */
  async #ensureCellsGeometry(cells: ReadonlySet<string>) {
    if (
      this.#mapId === null ||
      !this.#header ||
      !cells.size ||
      this.#allGeometryResident
    )
      return;
    const groups = new Map<
      string,
      { left: number; top: number; right: number; bottom: number }
    >();
    for (const cell of cells) {
      if (this.#saveFetchedCells.has(cell)) continue;
      const [x, y] = cell.split(':').map(Number);
      const key = `${Math.floor(x / 8)}:${Math.floor(y / 8)}`;
      const current = groups.get(key);
      if (current) {
        current.left = Math.min(current.left, x);
        current.top = Math.min(current.top, y);
        current.right = Math.max(current.right, x);
        current.bottom = Math.max(current.bottom, y);
      } else groups.set(key, { left: x, top: y, right: x, bottom: y });
    }
    for (const group of groups.values()) {
      const bounds = {
        x: group.left * mapChunkSize,
        y: group.top * mapChunkSize,
        width: (group.right - group.left + 1) * mapChunkSize,
        height: (group.bottom - group.top + 1) * mapChunkSize,
      };
      if (uncoveredSceneBounds(bounds, this.#covered).length)
        await this.#discover(bounds, true);
      else await this.#restoreKnownArea(bounds);
      for (let y = group.top; y <= group.bottom; y++)
        for (let x = group.left; x <= group.right; x++)
          this.#saveFetchedCells.add(cellKey(x, y));
    }
  }

  /** Дожидается загрузки геометрии, нужной для отрисовки области. */
  async #readyGeometry(bounds: WorldBounds) {
    await Promise.all(
      [...this.#storage.shapes.values()]
        .filter(
          (shape) =>
            (shape.minZoom ?? 0) <= 0 &&
            intersectsBounds(shape.getBounds(), bounds),
        )
        .map((shape) => shape.whenReady()),
    );
  }

  /** Рисует фигуры загруженных страниц, пересекающие заданные границы. */
  #drawScene(ctx: CanvasRenderingContext2D, bounds: WorldBounds) {
    const visit = (node: GraphNode) => {
      if (!node.visible) return;
      if (node instanceof ShapeNode) {
        if (
          (node.shape.minZoom ?? 0) > 0 ||
          !intersectsBounds(node.shape.getBounds(), bounds)
        )
          return;
        node.shape.render(ctx);
        return;
      }
      for (const child of [...node.children].sort(
        (a, b) => a.zIndex - b.zIndex,
      ))
        visit(child);
    };
    visit(this.#storage.nodesRoot());
  }

  /** Формирует список изменённых, удалённых и новых контейнеров сцены. */
  #containerChanges() {
    const current = new Set<string>();
    const changes: SceneContainerChange[] = [];

    const visit = (node: SerializedNode, parentId?: string) => {
      if (node.type === NodesTypes.SHAPE) return;
      current.add(node.id);
      const raw = 'layerData' in node ? node.layerData : null;
      const name =
        raw &&
        typeof raw === 'object' &&
        'name' in raw &&
        typeof raw.name === 'string'
          ? raw.name
          : 'Группа';
      changes.push({
        id: node.id,
        parentId,
        kind: node.type === NodesTypes.LAYER ? 'layer' : 'group',
        name,
        visible: node.visible,
        locked: node.locked ?? false,
        orderKey: node.zIndex,
        childIndex: node.childIndex ?? 0,
      });
      node.children.forEach((child) => visit(child, node.id));
    };

    visit(this.#storage.exportManifestNodes());
    for (const id of this.#knownContainers)
      if (!current.has(id))
        changes.push({
          id,
          kind: 'group',
          name: '',
          visible: false,
          locked: false,
          orderKey: 0,
          childIndex: 0,
          deleted: true,
        });
    return changes.filter(
      (item) =>
        !equalSceneContainers(item, this.#baselineContainers.get(item.id)),
    );
  }

  /** Вычисляет итоговые границы карты по загруженным фигурам и контейнерам. */
  #contentBounds() {
    const shapes = [...this.#storage.shapes.values()];
    const local = shapes.length
      ? shapes.map((shape) => shape.getBounds()).reduce(unionBounds)
      : createEmptyMapSceneHeader().bounds;
    const known = this.#viewportDetached
      ? null
      : (this.#storage.sceneBounds ?? this.#header?.bounds);
    return known ? unionBounds(local, known) : local;
  }

  /** Освобождает страницы вне активной области, сохраняя необходимые данные. */
  #evict(area: WorldBounds) {
    if (this.#allGeometryResident) return;
    for (const [key, page] of this.#pages) {
      if (this.#loaded.size <= WORKSHOP_STREAMING.loadedPages) break;
      const ids = this.#pageIds.get(key);
      if (!ids || !this.#loaded.has(key)) continue;
      const residentBounds = this.#partialPages.has(key)
        ? [...ids].flatMap((id) => {
            const shape = this.#storage.shapes.get(id);
            return shape ? [shape.getBounds()] : [];
          })
        : [page.bounds];
      if (residentBounds.some((bounds) => intersectsBounds(bounds, area)))
        continue;
      if ([...ids].some((id) => this.#storage.shapes.get(id)?.selected))
        continue;
      if (this.#signature(ids) !== this.#clean.get(key)) continue;

      this.#storage.releaseChunk(ids);
      for (const bounds of residentBounds)
        this.#viewportCoverage.forget(bounds);
      this.#partialPages.delete(key);
      for (const id of ids) this.#baselineRecords.delete(id);
      this.#loaded.delete(key);
      this.#pageIds.delete(key);
      this.#clean.delete(key);
    }
  }

  /** Восстанавливает локально подготовленный коммит после перезагрузки страницы. */
  async #restorePendingCommit(mapId: number, revision: number) {
    if (this.#mode.isReadOnly()) return;

    const accountId = this.#account.user()?.id;
    if (accountId === undefined) return;

    const commit = await this.#commits.pending(accountId, mapId);
    if (!commit) return;

    if (
      commit.version !== 1 ||
      commit.mapId !== mapId ||
      commit.accountId !== accountId ||
      (revision !== commit.expectedRevision &&
        revision !== commit.expectedRevision + 1)
    ) {
      this.error.set(
        'Незавершённое сохранение относится к другой версии карты. Оно осталось в браузере.',
      );
      this.#draftRecoveryError = true;
      return;
    }

    this.#recoveryBaseRevision = commit.expectedRevision;
    this.#viewportDetached = commit.replaceScene === true;
    this.#preparedCommit = commit;

    if (revision === 0) this.#storage.sceneBounds = commit.header.bounds;
    if (this.#storage.nodesRoot().id !== commit.header.rootId) {
      this.#storage.importSceneRoot(commit.header.rootId);
      this.#baselineContainers.clear();
      this.#knownContainers.clear();
    }
    this.#storage.importSceneContainers(
      commit.containers
        .filter((item) => !item.deleted)
        .map((item) => ({ ...item, parentId: item.parentId ?? null })),
      true,
    );

    for (const id of commit.removedIds) this.#storage.deletedShapeIds.add(id);
    await this.#storage.importChunk(
      JSON.stringify(
        commit.records.filter(
          (record) => !this.#storage.deletedShapeIds.has(record.shape.id),
        ),
      ),
      () => true,
      true,
    );

    for (const page of commit.pages) this.#dirtyPages.add(pageKey(page));
    this.error.set(
      'В браузере есть незавершённое сохранение. Нажмите «Сохранить», чтобы продолжить его.',
    );
  }

  /** Восстанавливает локальные изменения карты поверх загруженной ревизии. */
  async #restoreDraft(mapId: number, revision: number) {
    if (this.#mode.isReadOnly()) return;

    const accountId = this.#account.user()?.id;
    if (accountId === undefined) return;

    try {
      const draft = await this.#draftStore.read(accountId, mapId);
      if (!draft || draft.version !== 1) return;
      this.#viewportDetached = draft.replaceScene === true;

      if (
        draft.baseRevision !== revision &&
        draft.baseRevision !== this.#recoveryBaseRevision
      ) {
        this.error.set(
          'Локальный черновик относится к другой версии карты. Он сохранён в браузере.',
        );
        this.#draftRecoveryError = true;
        return;
      }

      if (
        draft.sourceMapId &&
        draft.sourceHeader &&
        !this.#preparedCommit &&
        revision === 0 &&
        isMapSceneHeaderV4(draft.sourceHeader)
      ) {
        this.#storage.importSceneRoot(draft.sourceHeader.rootId);
        this.#baselineContainers.clear();
        this.#knownContainers.clear();
        this.#mapId = draft.sourceMapId;
        this.#header = draft.sourceHeader;
        this.#remoteSceneEmpty = draft.sourceHeader.isEmpty === true;
        this.revision = draft.sourceRevision ?? 0;
        this.sceneMapId.set(draft.sourceMapId);
        this.sceneRevision.set(this.revision);
        this.#storage.sceneBounds = draft.sourceHeader.bounds;
        this.#draftTargetMapId = mapId;
        await this.#ensureParents([draft.sourceHeader.rootId], true);
        await this.#loadBootstrapTiles(draft.sourceHeader.bootstrap);
      } else if (
        draft.rootId &&
        this.#storage.nodesRoot().id !== draft.rootId &&
        !this.#preparedCommit
      ) {
        this.#storage.importSceneRoot(draft.rootId);
        this.#knownContainers.clear();
        this.#baselineContainers.clear();
      }

      this.#storage.importSceneContainers(
        draft.containers
          .filter((item) => !item.deleted)
          .map((item) => ({ ...item, parentId: item.parentId ?? null })),
        true,
      );
      for (const item of draft.containers) this.#knownContainers.add(item.id);
      for (const record of draft.records)
        this.#storage.deletedShapeIds.delete(record.shape.id);

      for (const id of draft.removedIds) this.#storage.deletedShapeIds.add(id);
      this.#storage.releaseChunk(new Set(draft.removedIds));
      await this.#storage.importChunk(
        JSON.stringify(
          draft.records.filter(
            (record) => !this.#storage.deletedShapeIds.has(record.shape.id),
          ),
        ),
        () => true,
        true,
      );

      for (const key of draft.changedPages) this.#dirtyPages.add(key);
      if (revision === 0 && !draft.sourceMapId && this.#storage.shapes.size)
        this.#storage.sceneBounds = this.#contentBounds();
    } catch {
      this.error.set(
        'Не удалось восстановить локальный черновик. Серверная карта не изменена.',
      );
      this.#draftRecoveryError = true;
    }
  }

  /** Планирует отложенную запись текущего черновика в локальное хранилище. */
  #saveDraft() {
    if (
      this.#draftRecoveryError ||
      this.#saving ||
      (this.#draftTargetMapId ?? this.#mapId) === null ||
      this.#mode.isReadOnly()
    )
      return;
    const accountId = this.#account.user()?.id;
    if (accountId === undefined) return;
    if (this.#draftTimer) clearTimeout(this.#draftTimer);
    const epoch = this.#epoch;
    this.#draftTimer = setTimeout(() => {
      if (epoch !== this.#epoch) return;
      this.#draftTimer = null;
      void this.#writeDraft().catch(() =>
        this.error.set('Не удалось сохранить локальный черновик в браузере.'),
      );
    }, 250);
  }

  /** Записывает локальный черновик и сохраняет информацию для его восстановления. */
  async #writeDraft() {
    if (this.#draftRecoveryError) return;
    const epoch = this.#epoch;
    const task = this.#persistDraft();
    this.#draftWriteTasks.add(task);
    try {
      await task;
      if (epoch === this.#epoch) this.#draftWriteFailed = false;
    } catch (error) {
      if (epoch === this.#epoch) this.#draftWriteFailed = true;
      throw error;
    } finally {
      this.#draftWriteTasks.delete(task);
    }
  }

  /** Формирует и записывает восстанавливаемый снимок локальных изменений карты. */
  async #persistDraft() {
    const mapId = this.#draftTargetMapId ?? this.#mapId;
    const sourceMapId = mapId !== this.#mapId ? this.#mapId : null;
    const revision =
      sourceMapId !== null || this.#header === null
        ? 0
        : (this.#preparedCommit?.expectedRevision ?? this.revision);
    const accountId = this.#account.user()?.id;
    if (mapId === null || accountId === undefined || this.#mode.isReadOnly())
      return;

    const current = this.#records();
    const currentIds = new Set(current.map((record) => record.shape.id));
    const stagedRecords = new Map(
      this.#preparedCommit?.records.map((record) => [
        record.shape.id,
        record,
      ]) ?? [],
    );

    const stagedRemoved = new Set(this.#preparedCommit?.removedIds ?? []);
    const records = current.filter((record) => {
      const before = stagedRemoved.has(record.shape.id)
        ? undefined
        : (stagedRecords.get(record.shape.id) ??
          this.#baselineRecords.get(record.shape.id));
      const normalized = {
        ...record,
        shape: { ...record.shape, selected: false },
        node: { ...record.node, isDirty: false },
      };
      const baseline = before && {
        ...before,
        shape: { ...before.shape, selected: false },
        node: { ...before.node, isDirty: false },
      };
      return (
        !baseline || JSON.stringify(normalized) !== JSON.stringify(baseline)
      );
    });

    const removedIds = [
      ...new Set([
        ...this.#storage.deletedShapeIds,
        ...[...this.#baselineRecords.keys(), ...stagedRecords.keys()].filter(
          (id) => !currentIds.has(id),
        ),
      ]),
    ];

    const changedPages = new Set(this.#dirtyPages);
    for (const [key, ids] of this.#pageIds)
      if (
        [...ids].some(
          (id) =>
            removedIds.includes(id) ||
            records.some((record) => record.shape.id === id),
        )
      )
        changedPages.add(key);
    for (const record of records) {
      const shape = this.#storage.shapes.get(record.shape.id);
      if (!shape) continue;
      const bounds = shape.getBounds();
      changedPages.add(`${mapCellOf(bounds.x)}:${mapCellOf(bounds.y)}:0`);
    }

    const containers = this.#containerChanges();
    if (
      !records.length &&
      !removedIds.length &&
      !changedPages.size &&
      !containers.length &&
      sourceMapId === null
    ) {
      await this.#draftStore.remove(accountId, mapId);
      return;
    }

    await this.#draftStore.write({
      version: 1,
      accountId,
      mapId,
      baseRevision: revision,
      ...(this.#viewportDetached ? { replaceScene: true } : {}),
      rootId: this.#storage.nodesRoot().id,
      ...(sourceMapId !== null && this.#header
        ? {
            sourceMapId,
            sourceRevision: this.revision,
            sourceHeader: this.#header,
          }
        : {}),
      changedPages: [...changedPages],
      removedIds,
      records,
      containers,
    });
  }
}
