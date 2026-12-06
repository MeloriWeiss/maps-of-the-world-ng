import { TestBed } from '@angular/core/testing';
import { HttpClient, HttpParams } from '@angular/common/http';
import { signal } from '@angular/core';
import { randomUUID } from 'node:crypto';
import { deserialize, serialize } from 'node:v8';
import { of, Subject } from 'rxjs';
import { ModalService } from '@wm/web/common-ui';
import { CurrentAccountStore } from '@wm/web/data-access/profile';
import {
  createEmptyMapSceneHeader,
  mapGeometryZoomBand,
} from '@wm/shared/workshop';
import { WorkshopChunksService } from './workshop-chunks.service';
import { WorkshopSceneGraphStorageService } from './workshop-scene-graph-storage.service';
import { WorkshopCoordsService } from './workshop-coords.service';
import { WorkshopModeService } from './workshop-mode.service';
import { WorkshopSceneCommitCoordinator } from './workshop-scene-commit-coordinator';
import { WorkshopSceneDraftStore } from './workshop-scene-draft.store';
import { SceneOperationJournal } from './scene-operation-journal';
import { RectangleShape } from '../shapes';
import { ShapeNode } from '../nodes';
import type { PreparedSceneCommit } from './scene-commit.types';
import type { SceneGeometryResponse } from '../interfaces/workshop-chunks';
import type { SerializedChunkShape } from '../interfaces/workshop-scene-graph-storage';

describe('Загрузка геометрии экрана и полнота сохранения', () => {
  const originalUuid = Object.getOwnPropertyDescriptor(crypto, 'randomUUID');
  const originalBitmap = Object.getOwnPropertyDescriptor(
    globalThis,
    'createImageBitmap',
  );
  const originalClone = Object.getOwnPropertyDescriptor(
    globalThis,
    'structuredClone',
  );
  beforeAll(() => {
    Object.defineProperty(crypto, 'randomUUID', {
      configurable: true,
      value: randomUUID,
    });
    Object.defineProperty(globalThis, 'createImageBitmap', {
      configurable: true,
      value: async () => ({ close: () => undefined }),
    });
    if (typeof globalThis.structuredClone !== 'function')
      Object.defineProperty(globalThis, 'structuredClone', {
        configurable: true,
        value: (value: unknown): unknown => deserialize(serialize(value)),
      });
  });
  afterAll(() => {
    if (originalUuid) Object.defineProperty(crypto, 'randomUUID', originalUuid);
    else Reflect.deleteProperty(crypto, 'randomUUID');
    if (originalBitmap)
      Object.defineProperty(globalThis, 'createImageBitmap', originalBitmap);
    else Reflect.deleteProperty(globalThis, 'createImageBitmap');
    if (originalClone)
      Object.defineProperty(globalThis, 'structuredClone', originalClone);
    else Reflect.deleteProperty(globalThis, 'structuredClone');
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    jest.restoreAllMocks();
  });

  async function setup() {
    jest
      .spyOn(WorkshopSceneDraftStore.prototype, 'read')
      .mockResolvedValue(null);
    jest.spyOn(WorkshopSceneDraftStore.prototype, 'write').mockResolvedValue();
    jest.spyOn(WorkshopSceneDraftStore.prototype, 'remove').mockResolvedValue();
    jest.spyOn(SceneOperationJournal.prototype, 'flush').mockResolvedValue(0);
    const source = new WorkshopSceneGraphStorageService();
    source.importSceneRoot('map-root');
    for (const x of [100, 1600]) {
      const shape = new RectangleShape({
        x,
        y: 100,
        width: 40,
        height: 40,
        opacity: 1,
        strokeWidth: 0,
        strokeColor: 'var(--text-primary-color)',
        fillColor: 'var(--bg-primary-color)',
      });
      const node = new ShapeNode(shape);
      source.nodesRoot().addChild(node);
      source.nodes.set(node.id, node);
      source.shapes.set(shape.id, shape);
    }
    let records = source.exportShapeRecords(new Set(source.shapes.keys()));
    const header = {
      ...createEmptyMapSceneHeader(),
      bounds: { x: 0, y: 0, width: 2048, height: 2048 },
      previewMinLevel: 0,
      previewContentVersion: 3,
      previewContentRevision: 1,
      revision: 1,
      supportsViewportGeometry: true,
      supportsCachedPages: true,
    };
    const root = {
      id: header.rootId,
      parentId: null,
      kind: 'layer',
      name: 'Карта',
      visible: true,
      locked: false,
      orderKey: 0,
      childIndex: 0,
    };
    const page = { cellX: 0, cellY: 0, pageId: 0, bounds: header.bounds };
    const stop = new Error('STOP_AFTER_PREPARED_PAYLOAD');
    const prepare = jest
      .fn<Promise<void>, [PreparedSceneCommit]>()
      .mockRejectedValue(stop);
    const delayed = new Subject<SceneGeometryResponse>();
    let delayGeometry = false;
    const get = jest.fn((url: string, options?: { params?: HttpParams }) => {
      if (url.endsWith('/scene')) return of(header);
      if (url.includes('/containers/')) return of([root]);
      if (url.endsWith('/geometry')) {
        if (delayGeometry) return delayed;
        const x = Number(options?.params?.get('x') ?? 0);
        const width = Number(options?.params?.get('width') ?? 512);
        return of({
          items: records
            .filter(
              (record) =>
                record.bounds &&
                record.bounds.x < x + width &&
                record.bounds.x + record.bounds.width > x,
            )
            .map((record) => ({ page, record: JSON.stringify(record) })),
          containers: [root],
          nextCursor: null,
          zoomBucket: mapGeometryZoomBand(
            Number(options?.params?.get('zoom') ?? 1),
          ).bucket,
        });
      }
      if (url.endsWith('/chunks'))
        return of({
          items: [{ ...page, body: JSON.stringify(records) }],
          nextCursor: null,
          complete: true,
        });
      if (url.endsWith('/tiles')) return of([]);
      throw new Error(`Unexpected request: ${url}`);
    });
    const coords = {
      zoom: 1,
      worldViewport: { x: 0, y: 0, width: 512, height: 512 },
    };
    TestBed.configureTestingModule({
      providers: [
        WorkshopChunksService,
        WorkshopSceneGraphStorageService,
        { provide: HttpClient, useValue: { get } },
        { provide: ModalService, useValue: {} },
        { provide: WorkshopCoordsService, useValue: coords },
        { provide: CurrentAccountStore, useValue: { user: signal({ id: 7 }) } },
        {
          provide: WorkshopModeService,
          useValue: { isReadOnly: signal(false) },
        },
        {
          provide: WorkshopSceneCommitCoordinator,
          useValue: {
            pending: jest.fn().mockResolvedValue(null),
            prepare,
          },
        },
      ],
    });
    const chunks = TestBed.inject(WorkshopChunksService);
    const storage = TestBed.inject(WorkshopSceneGraphStorageService);
    await chunks.open(91, JSON.stringify(header), 1);
    return {
      chunks,
      storage,
      coords,
      get,
      prepare,
      stop,
      records,
      header,
      delayed,
      setRecords: (next: SerializedChunkShape[]) => {
        records = next;
      },
      delayGeometry: () => {
        delayGeometry = true;
      },
    };
  }

  it('загружает экран с малым запасом, повторно использует его и отменяет устаревший запрос', async () => {
    const state = await setup();
    state.chunks.update(state.coords.worldViewport);
    await settle();
    expect(state.chunks.error()).toBe('');
    expect(state.storage.shapes.size).toBe(1);
    expect(state.chunks.hasUnsavedChanges()).toBe(false);
    const first = state.get.mock.calls.find(([url]) =>
      url.endsWith('/geometry'),
    );
    expect(Number(first?.[1]?.params?.get('width'))).toBeCloseTo(512 * 1.16);
    state.coords.worldViewport = { ...state.coords.worldViewport, x: 20 };
    state.chunks.update(state.coords.worldViewport);
    await settle();
    expect(
      state.get.mock.calls.filter(([url]) => url.endsWith('/geometry')),
    ).toHaveLength(1);
    expect(
      state.get.mock.calls.some(
        ([url]) => url.endsWith('/chunks') || url.endsWith('/tiles'),
      ),
    ).toBe(false);

    state.delayGeometry();
    state.coords.worldViewport = { ...state.coords.worldViewport, x: 1000 };
    state.chunks.update(state.coords.worldViewport);
    expect(state.delayed.observers).toHaveLength(1);
    state.coords.worldViewport = { ...state.coords.worldViewport, x: 1600 };
    state.chunks.update(state.coords.worldViewport);
    // У старого запроса больше нет подписчика, у нового остаётся ровно один.
    expect(state.delayed.observers).toHaveLength(1);
    state.chunks.reset();
    expect(state.delayed.observers).toHaveLength(0);
  });

  it('перед сохранением дополняет страницу и сохраняет невидимую фигуру и локальное перемещение', async () => {
    const state = await setup();
    state.chunks.update(state.coords.worldViewport);
    await settle();
    const visibleId = state.records[0].shape.id;
    const hiddenId = state.records[1].shape.id;
    const visible = state.storage.shapes.get(visibleId);
    if (!(visible instanceof RectangleShape))
      throw new Error('Rectangle was not loaded');
    visible.x = 200;

    // PNG не является предметом этого теста; проверяется полный подготовленный payload.
    const context = {
      setTransform: jest.fn(),
      clearRect: jest.fn(),
      save: jest.fn(),
      restore: jest.fn(),
      beginPath: jest.fn(),
      fillRect: jest.fn(),
      strokeRect: jest.fn(),
      drawImage: jest.fn(),
      rect: jest.fn(),
      clip: jest.fn(),
      globalAlpha: 1,
    };
    const canvasContext = jest.spyOn(HTMLCanvasElement.prototype, 'getContext');
    canvasContext.mockImplementation(
      () => context as unknown as CanvasRenderingContext2D,
    );
    jest
      .spyOn(HTMLCanvasElement.prototype, 'toBlob')
      .mockImplementation((callback) =>
        callback(new Blob(['PNG'], { type: 'image/png' })),
      );
    await expect(state.chunks.save(91)).rejects.toBe(state.stop);
    expect(state.get.mock.calls.some(([url]) => url.endsWith('/chunks'))).toBe(
      true,
    );
    const prepared = state.prepare.mock.calls[0][0];
    const uploaded: SerializedChunkShape[] = prepared.pages.flatMap((page) =>
      JSON.parse(page.body),
    );
    expect(uploaded.map((record) => record.shape.id).sort()).toEqual(
      [visibleId, hiddenId].sort(),
    );
    expect(
      uploaded.find((record) => record.shape.id === visibleId)?.shape,
    ).toMatchObject({ x: 200 });
    expect(
      uploaded.find((record) => record.shape.id === hiddenId)?.shape,
    ).toMatchObject({ x: 1600 });

    state.setRecords(uploaded);
    await state.chunks.open(91, JSON.stringify(state.header), 1);
    state.chunks.update(state.coords.worldViewport);
    await settle();
    expect(state.storage.shapes.get(visibleId)).toMatchObject({ x: 200 });
    state.coords.worldViewport = { ...state.coords.worldViewport, x: 1400 };
    state.chunks.update(state.coords.worldViewport);
    await settle();
    expect(state.storage.shapes.get(hiddenId)).toMatchObject({ x: 1600 });
  });
});

/** Пропускает завершение HTTP и асинхронного восстановления фигур без таймеров рендера. */
async function settle() {
  for (let index = 0; index < 12; index++) await Promise.resolve();
}
