import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { randomUUID } from 'node:crypto';
import { WorkshopWorldGeneratorService } from './workshop-world-generator.service';
import { WorkshopSceneGraphStorageService } from '../../services/workshop-scene-graph-storage.service';
import { WorkshopShapesService } from '../../services/workshop-shapes.service';
import { WorkshopPanningService } from '../../services/workshop-panning.service';
import { WorkshopCanvasManagerService } from '../../services/workshop-canvas-manager.service';
import { WorkshopModeService } from '../../services/workshop-mode.service';
import { LayerNode, GraphNode } from '../../nodes';
import { Shape, RectangleShape, TextureStrokeShape } from '../../shapes';
import type { WorldGenerationPreview } from '../interfaces/world-geography';

describe('Безопасная замена генерации', () => {
  const originalUuid = Object.getOwnPropertyDescriptor(crypto, 'randomUUID');
  beforeAll(() =>
    Object.defineProperty(crypto, 'randomUUID', {
      configurable: true,
      value: randomUUID,
    }),
  );
  afterAll(() => {
    if (originalUuid) Object.defineProperty(crypto, 'randomUUID', originalUuid);
    else Reflect.deleteProperty(crypto, 'randomUUID');
  });
  afterEach(() => jest.restoreAllMocks());

  function setup() {
    const oldRoot = new LayerNode({ name: 'Прежняя карта' });
    const oldShape = new RectangleShape({ x: 0, y: 0, width: 10, height: 10 });
    const storage = {
      nodesRoot: signal(oldRoot),
      nodes: new Map<string, GraphNode>([[oldRoot.id, oldRoot]]),
      shapes: new Map<string, Shape>([[oldShape.id, oldShape]]),
      activeNodeId: signal<string | null>(oldRoot.id),
      graphVersion: signal(0),
      saveToStorage: jest.fn(),
    };
    const canvas = {
      clearUserContent: jest.fn(() => {
        storage.shapes.clear();
        storage.nodes.clear();
        const root = new LayerNode({});
        storage.nodesRoot.set(root);
        storage.nodes.set(root.id, root);
      }),
      requestRedraw: jest.fn(),
    };
    const mode = { isReadOnly: signal(false) };
    TestBed.configureTestingModule({
      providers: [
        WorkshopWorldGeneratorService,
        { provide: WorkshopSceneGraphStorageService, useValue: storage },
        {
          provide: WorkshopShapesService,
          useValue: {
            endOperation: jest.fn(),
            beginOperation: jest.fn(),
            resetHistory: jest.fn(),
          },
        },
        {
          provide: WorkshopPanningService,
          useValue: { setWorldBounds: jest.fn(), fitBounds: jest.fn() },
        },
        { provide: WorkshopCanvasManagerService, useValue: canvas },
        { provide: WorkshopModeService, useValue: mode },
      ],
    });
    const preview: WorldGenerationPreview = {
      config: {
        version: 1,
        algorithmVersion: 1,
        seed: 'test',
        width: 100,
        landPercent: 35,
        continents: 1,
        forestPercent: 0,
        textures: {},
      },
      geography: { columns: 1, rows: 1, land: [], markers: [] },
    };
    return {
      service: TestBed.inject(WorkshopWorldGeneratorService),
      storage,
      canvas,
      mode,
      oldRoot,
      oldShape,
      preview,
    };
  }

  it('заменяет прежние фигуры, а не добавляет вторую карту поверх них', async () => {
    const { service, storage, canvas, oldShape, preview } = setup();
    await service.apply(preview);
    expect(canvas.clearUserContent).toHaveBeenCalledTimes(1);
    expect(storage.shapes.has(oldShape.id)).toBe(false);
    expect(storage.shapes.size).toBe(1);
    expect(storage.saveToStorage).toHaveBeenCalledTimes(1);
  });

  it('ошибка подготовки текстуры оставляет старую карту неизменной', async () => {
    const { service, storage, canvas, oldRoot, oldShape, preview } = setup();
    preview.config.textures.water = {
      textureId: 'missing',
      scale: 1,
      aspectRatio: 1,
    };
    jest
      .spyOn(TextureStrokeShape.prototype, 'whenReady')
      .mockRejectedValueOnce(new Error('Texture unavailable'));
    await expect(service.apply(preview)).rejects.toThrow('Texture unavailable');
    expect(canvas.clearUserContent).not.toHaveBeenCalled();
    expect(storage.nodesRoot()).toBe(oldRoot);
    expect(storage.shapes.get(oldShape.id)).toBe(oldShape);
    expect(storage.saveToStorage).not.toHaveBeenCalled();
  });

  it('закрытие редактора во время подготовки не изменяет прежнюю сцену', async () => {
    const { service, canvas, preview } = setup();
    const pending = service.apply(preview);
    TestBed.resetTestingModule();
    await expect(pending).rejects.toThrow('Редактор закрыт');
    expect(canvas.clearUserContent).not.toHaveBeenCalled();
  });
});
