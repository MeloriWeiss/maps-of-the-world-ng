import { inject, Injectable } from '@angular/core';
import {
  WorldGenerationConfig,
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
import { WORLD_DETAIL } from '../consts/world-generation';
import { editorShapeRenderContext } from '../../rendering/shape-render-context';
import type { GeneratedWorldSummary } from '../../interfaces/workshop-world-generator';

/** Преобразует независимую географию в редактируемые объекты Workshop. */
@Injectable()
export class WorkshopWorldGeneratorService {
  #storage = inject(WorkshopSceneGraphStorageService);
  #history = inject(WorkshopShapesService);
  #panning = inject(WorkshopPanningService);
  #canvas = inject(WorkshopCanvasManagerService);
  #mode = inject(WorkshopModeService);

  /** Предпросмотр не читает и не изменяет открытую сцену. */
  preview(config: WorldGenerationConfig): WorldGenerationPreview {
    return {
      config: structuredClone(config),
      geography: generateWorldGeography(config),
    };
  }

  /**
   * Подготавливает изображения до изменения сцены и добавляет мир одной операцией.
   * Существующие объекты сохраняются; невыбранные текстуры заменяются условными цветами.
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
    const water = config.textures.water;
    for (let row = 0; row < geography.rows; row++) {
      shapes.push(
        this.#surface('water', water, 0, row * cell, config.width, cell),
      );
    }
    for (const run of geography.land) {
      shapes.push(
        this.#surface(
          'land',
          config.textures.land,
          run.x * cell,
          run.y * cell,
          run.length * cell,
          cell,
        ),
      );
    }
    for (const role of ['forest', 'mountain'] as const) {
      const assignment = config.textures[role];
      const markers = geography.markers.filter(
        (marker) => marker.role === role,
      );
      if (assignment && markers.length) {
        shapes.push(
          new StampShape({
            name: role === 'forest' ? 'Леса' : 'Горы',
            textureId: assignment.textureId,
            textureUrl: this.#textureUrl(assignment.textureId),
            opacity: 1,
            strokeWidth: 0,
            strokeColor: `--world-${role}-color`,
            instances: markers.map((marker) => ({
              x: marker.x * cell,
              y: marker.y * cell,
              width: assignment.scale * marker.size,
              height: assignment.scale * marker.size * assignment.aspectRatio,
              rotation: 0,
            })),
          }),
        );
        continue;
      }
      for (const marker of markers) {
        shapes.push(
          new RectangleShape({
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
    // По одному запросу подготовки на изображение, а не на каждый мазок.
    if (config.algorithmVersion === 2) {
      for (const shape of shapes) {
        if (shape instanceof StampShape || shape instanceof RectangleShape) {
          shape.minZoom = WORLD_DETAIL.cityScreenWidth / config.width;
        }
      }
    }
    const generatedLayers = [
      { layer, shapes },
      ...(config.algorithmVersion === 2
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
    this.#history.beginOperation();
    const firstZIndex =
      Math.max(
        0,
        ...this.#storage.nodesRoot().children.map((node) => node.zIndex),
      ) + 1;
    generatedLayers.forEach((generated, layerIndex) => {
      generated.layer.zIndex = firstZIndex + layerIndex;
      targetRoot.addChild(generated.layer);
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
