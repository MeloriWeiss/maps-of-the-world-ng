import { DestroyRef, inject, Injectable } from '@angular/core';
import {
  WorldGenerationConfig,
  worldTextureVariants,
  WorldTextureAssignment,
  WorldTextureRole,
} from '@wm/shared/workshop';
import { LayerNode, ShapeNode } from '../../nodes';
import {
  RectangleShape,
  Shape,
  StampShape,
  TextureStrokeShape,
} from '../../shapes';
import { WorldGenerationPreview } from '../interfaces/world-geography';
import { WorkshopSceneGraphStorageService } from '../../services/workshop-scene-graph-storage.service';
import { WorkshopShapesService } from '../../services/workshop-shapes.service';
import { WorkshopPanningService } from '../../services/workshop-panning.service';
import { WorkshopCanvasManagerService } from '../../services/workshop-canvas-manager.service';
import { WorkshopModeService } from '../../services/workshop-mode.service';
import { generateWorldGeography } from '../utils/world-geography';
import { generateWorldSettlements } from '../utils/world-settlements';
import {
  worldSurfaceRuns,
  worldMarkerPlacements,
} from '../utils/world-texture-placement';
import { hashSeed } from '../../services/utils/seeded-random';
import { editorShapeRenderContext } from '../../rendering/shape-render-context';
import type { GeneratedWorldSummary } from '../../interfaces/workshop-world-generator';

/** Преобразует независимую географию в редактируемые объекты Workshop. */
@Injectable()
export class WorkshopWorldGeneratorService {
  readonly #destroyRef = inject(DestroyRef);
  #destroyed = false;
  #storage = inject(WorkshopSceneGraphStorageService);
  #history = inject(WorkshopShapesService);
  #panning = inject(WorkshopPanningService);
  #canvas = inject(WorkshopCanvasManagerService);
  #mode = inject(WorkshopModeService);

  constructor() {
    this.#destroyRef.onDestroy(() => {
      this.#destroyed = true;
    });
  }

  /** Предпросмотр не читает и не изменяет открытую сцену. */
  preview(config: WorldGenerationConfig): WorldGenerationPreview {
    return {
      config: structuredClone(config),
      geography: generateWorldGeography(config),
    };
  }

  /**
   * Подготавливает мир и изображения до замены содержимого сцены.
   * При ошибке подготовки прежняя карта сохраняется; невыбранные текстуры заменяются условными цветами.
   */
  async apply(preview: WorldGenerationPreview): Promise<GeneratedWorldSummary> {
    if (this.#mode.isReadOnly())
      throw new Error('Карта открыта только для чтения');
    const targetRoot = this.#storage.nodesRoot();
    const { config, geography } = preview;
    const cell = config.width / geography.columns;
    const height = cell * geography.rows;
    const layer = new LayerNode({ name: `Мир · ${config.seed}` });
    const shapes: Shape[] = [];
    const water = worldTextureVariants(config.textures.water);
    const land = worldTextureVariants(config.textures.land);
    const waterSeed = hashSeed(`${config.seed}:textures:water`);
    const landSeed = hashSeed(`${config.seed}:textures:land`);
    for (let row = 0; row < geography.rows; row++) {
      for (const run of worldSurfaceRuns(
        { x: 0, y: row, length: geography.columns },
        water,
        waterSeed,
      )) {
        shapes.push(
          this.#surface(
            'water',
            run.texture,
            run.x * cell,
            row * cell,
            run.length * cell,
            cell,
          ),
        );
      }
    }
    for (const run of geography.land) {
      for (const segment of worldSurfaceRuns(run, land, landSeed)) {
        shapes.push(
          this.#surface(
            'land',
            segment.texture,
            segment.x * cell,
            segment.y * cell,
            segment.length * cell,
            cell,
          ),
        );
      }
    }
    for (const role of ['forest', 'mountain'] as const) {
      const variants = worldTextureVariants(config.textures[role]);
      const markers = geography.markers.filter(
        (marker) => marker.role === role,
      );
      if (variants.length && markers.length) {
        const seed = hashSeed(`${config.seed}:textures:${role}`);
        const placements = worldMarkerPlacements(markers, variants, seed);
        for (const { texture: assignment, marker } of placements) {
          shapes.push(
            new StampShape({
              name: role === 'forest' ? 'Дерево' : 'Гора',
              mapObjectType: role,
              textureId: assignment.textureId,
              textureUrl: this.#textureUrl(assignment.textureId),
              opacity: 1,
              strokeWidth: 0,
              strokeColor: `--world-${role}-color`,
              instances: [
                {
                  x: marker.x * cell,
                  y: marker.y * cell,
                  width: assignment.scale * marker.size,
                  height:
                    assignment.scale * marker.size * assignment.aspectRatio,
                  rotation: 0,
                },
              ],
            }),
          );
        }
        continue;
      }
      for (const marker of markers) {
        shapes.push(
          new RectangleShape({
            name: role === 'forest' ? 'Дерево' : 'Гора',
            mapObjectType: role,
            x: marker.x * cell - cell / 4,
            y: marker.y * cell - cell / 4,
            width: cell / 2,
            height: cell / 2,
            fillColor: `--world-${role}-color`,
            strokeColor: `--world-${role}-color`,
            strokeWidth: 0,
            opacity: 1,
          }),
        );
      }
    }
    // Независимые объекты используют общую автоматическую детализацию по экранному размеру.
    const generatedLayers = [
      { layer, shapes },
      ...(config.algorithmVersion >= 2
        ? generateWorldSettlements(config, geography).map((detail) => ({
            layer: new LayerNode({ name: `${detail.name} · ${config.seed}` }),
            shapes: detail.shapes,
          }))
        : []),
    ];
    const sources = new Map<string, Shape>();
    for (const shape of shapes) {
      if ('textureId' in shape && typeof shape.textureId === 'string')
        sources.set(shape.textureId, shape);
    }
    await Promise.all([...sources.values()].map((shape) => shape.whenReady()));
    if (this.#destroyed) throw new Error('Редактор закрыт');
    for (const id of sources.keys()) {
      if (
        !editorShapeRenderContext.images.source(
          { textureId: id, url: this.#textureUrl(id) },
          Infinity,
        )
      ) {
        throw new Error('Изображение текстуры недоступно');
      }
    }
    if (this.#mode.isReadOnly())
      throw new Error('Карта открыта только для чтения');
    if (this.#storage.nodesRoot() !== targetRoot)
      throw new Error('Открытая карта изменилась');

    this.#history.endOperation();
    await this.#canvas.clearUserContent();
    if (this.#destroyed) throw new Error('Редактор закрыт');
    this.#history.resetHistory();
    const destinationRoot = this.#storage.nodesRoot();
    this.#history.beginOperation();
    const firstZIndex =
      Math.max(
        0,
        ...this.#storage.nodesRoot().children.map((node) => node.zIndex),
      ) + 1;
    generatedLayers.forEach((generated, layerIndex) => {
      generated.layer.zIndex = firstZIndex + layerIndex;
      destinationRoot.addChild(generated.layer);
      this.#storage.nodes.set(generated.layer.id, generated.layer);
      generated.shapes.forEach((shape, index) => {
        shape.layerId = generated.layer.id;
        const node = new ShapeNode(shape);
        node.zIndex = index;
        generated.layer.addChild(node);
        this.#storage.shapes.set(shape.id, shape);
        this.#storage.nodes.set(node.id, node);
      });
    });
    this.#storage.activeNodeId.set(layer.id);
    this.#storage.graphVersion.update((version) => version + 1);
    this.#history.endOperation();
    this.#storage.saveToStorage();
    const bounds = { x: 0, y: 0, width: config.width, height };
    this.#panning.setWorldBounds(bounds);
    this.#panning.fitBounds(bounds);
    this.#canvas.requestRedraw();
    return {
      seed: config.seed,
      objects: generatedLayers.reduce(
        (count, generated) => count + generated.shapes.length,
        0,
      ),
    };
  }

  /** Горизонтальные мазки используют существующий формат сериализации текстур. */
  #surface(
    role: WorldTextureRole,
    assignment: WorldTextureAssignment | undefined,
    x: number,
    y: number,
    width: number,
    cell: number,
  ) {
    return new TextureStrokeShape({
      name: role === 'water' ? 'Вода' : 'Суша',
      points: [
        { x: x + cell / 2, y: y + cell / 2 },
        { x: x + width - cell / 2, y: y + cell / 2 },
      ],
      textureId: assignment?.textureId ?? null,
      textureUrl: assignment ? this.#textureUrl(assignment.textureId) : null,
      textureScale: assignment?.scale ?? 1,
      textureRotation: 0,
      textureColor: `--world-${role}-color`,
      strokeColor: `--world-${role}-color`,
      strokeWidth: cell * 1.05,
      opacity: 1,
    });
  }

  /** URL соответствует существующему защищённому endpoint текстур. */
  #textureUrl(id: string) {
    return `/api/textures/${encodeURIComponent(id)}/file`;
  }
}
