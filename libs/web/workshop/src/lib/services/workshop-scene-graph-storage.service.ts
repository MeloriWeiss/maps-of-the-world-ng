import { BROWSER_STORAGE_KEYS } from '@wm/web/data-access/shared';
import type {
  SerializedShapeNode,
  SerializedChunkShape,
  SerializedNode,
  SerializedShape,
  WorkshopSnapshot,
} from '../interfaces/workshop-scene-graph-storage';
import { Injectable, signal } from '@angular/core';
import type { SceneMutation } from './scene-history';
import { NodesTypes, ShapesTypes } from '../consts';
import { isMapChunkBody } from '@wm/shared/workshop';
import { GraphNode, GroupNode, LayerNode, ShapeNode } from '../nodes';
import { restoreSerializedShape } from '../shapes/restore-serialized-shape';
import {
  Text,
  StampShape,
  Line,
  LineShape,
  Rectangle,
  RectangleShape,
  Shape,
  TextureStroke,
} from '../shapes';

/** Сериализует и восстанавливает граф сцены для локальных снимков. */
@Injectable()
export class WorkshopSceneGraphStorageService {
  #streamVersion = 0;

  /** Версия содержимого растра: подгрузка и выгрузка страниц не меняют сохранённую сцену. */
  get rasterVersion() {
    return this.graphVersion() - this.#streamVersion;
  }

  persistRemoteDraft: (() => void) | null = null;
  persistCompletedOperation:
    | ((mutation: SceneMutation, direction: 'undo' | 'redo') => void)
    | null = null;
  readonly deletedShapeIds = new Set<string>();
  sceneBounds: import('@wm/shared/workshop').WorldBounds | null = null;
  #pendingNodes = new Map<
    string,
    { node: SerializedShapeNode; parentId: string; index: number }
  >();
  #nodeOrder = new Map<string, number>();
  #nodeParent = new Map<string, string>();

  /** Создаёт корневой узел сцены и очищает состояние предыдущей карты. */
  importSceneRoot(id: string) {
    this.shapes.clear();
    this.nodes.clear();
    this.deletedShapeIds.clear();
    this.#pendingNodes.clear();
    this.#nodeOrder.clear();
    this.#nodeParent.clear();
    const root = new LayerNode({ name: 'Карта' });

    this.#setReadonlyId(root, id);
    this.nodes.set(id, root);
    this.nodesRoot.set(root);
    this.activeNodeId.set(id);
    this.graphVersion.update((value) => value + 1);
  }

  /**
   * Импортирует слои и группы из описания сцены.
   *
   * @param containers Описания контейнеров, их порядка и родительских узлов.
   * @param overwrite Нужно ли обновлять уже существующие контейнеры.
   */
  importSceneContainers(
    containers: readonly {
      id: string;
      parentId: string | null;
      kind: string;
      name: string;
      visible: boolean;
      locked: boolean;
      orderKey: number;
      childIndex: number;
    }[],
    overwrite = false,
  ) {
    // В черновике контейнеры могут идти в порядке изменения, а не от корня.
    // Обрабатываем дочерние узлы только после появления их родителей в графе.
    const ordered: (typeof containers)[number][] = [];
    const available = new Set(this.nodes.keys());
    let pending = [...containers];
    while (pending.length) {
      const deferred: typeof pending = [];
      for (const item of pending) {
        if (item.parentId !== null && !available.has(item.parentId)) {
          deferred.push(item);
          continue;
        }
        ordered.push(item);
        if (item.parentId !== null || available.has(item.id))
          available.add(item.id);
      }
      if (deferred.length === pending.length) break;
      pending = deferred;
    }

    for (const item of ordered) {
      const existing = this.nodes.get(item.id);
      if (existing) {
        if (!overwrite) continue;
        this.#nodeOrder.set(item.id, item.childIndex);
        existing.visible = item.visible;
        existing.locked = item.locked;
        existing.zIndex = item.orderKey;
        if (existing instanceof LayerNode)
          existing.layerData = { name: item.name };

        const parent = item.parentId ? this.nodes.get(item.parentId) : null;
        if (parent && existing.parent !== parent) {
          existing.parent?.removeChild(existing.id);
          parent.addChild(existing);
        }
        existing.parent?.children.sort(
          (a, b) =>
            (this.#nodeOrder.get(a.id) ?? a.zIndex) -
            (this.#nodeOrder.get(b.id) ?? b.zIndex),
        );

        continue;
      }

      const parent = item.parentId ? this.nodes.get(item.parentId) : null;
      if (!parent) continue;
      const node =
        item.kind === 'layer'
          ? new LayerNode({ name: item.name })
          : new GroupNode();
      this.#setReadonlyId(node, item.id);
      node.visible = item.visible;
      node.locked = item.locked;
      node.zIndex = item.orderKey;
      parent.addChild(node);
      this.#nodeOrder.set(node.id, item.childIndex);
      this.#nodeParent.set(node.id, parent.id);
      parent.children.sort(
        (a, b) =>
          (this.#nodeOrder.get(a.id) ?? a.zIndex) -
          (this.#nodeOrder.get(b.id) ?? b.zIndex),
      );
      this.nodes.set(node.id, node);
    }

    if (!overwrite) this.#streamVersion += 1;
    this.graphVersion.update((value) => value + 1);
  }

  /** Индексирует сериализованные узлы для последующей подстановки страниц фигур. */
  indexSceneNodes(nodes: SerializedNode) {
    this.#pendingNodes.clear();
    this.#nodeOrder.clear();
    this.#nodeParent.clear();
    const visit = (node: SerializedNode) =>
      node.children.forEach((child, index) => {
        const childIndex = child.childIndex ?? index;
        this.#nodeOrder.set(child.id, childIndex);
        this.#nodeParent.set(child.id, node.id);
        if (child.type === NodesTypes.SHAPE)
          this.#pendingNodes.set(child.shapeId, {
            node: child,
            parentId: node.id,
            index: childIndex,
          });
        else visit(child);
      });
    visit(nodes);
  }

  /** Возвращает отложенный узел фигуры по её идентификатору. */
  pendingChunkNode(shapeId: string) {
    return this.#pendingNodes.get(shapeId);
  }

  /** Возвращает следующий свободный индекс дочернего узла контейнера. */
  nextChunkChildIndex(parentId: string) {
    let next = 0;
    for (const pending of this.#pendingNodes.values()) {
      if (pending.parentId === parentId)
        next = Math.max(next, pending.index + 1);
    }
    return next;
  }

  /** Обновляет отложенные метаданные фигур после замены страницы сцены. */
  replaceChunkMetadata(
    removedIds: ReadonlySet<string>,
    records: readonly SerializedChunkShape[],
  ) {
    for (const id of removedIds) {
      const pending = this.#pendingNodes.get(id);
      this.#pendingNodes.delete(id);
      if (pending) {
        this.#nodeOrder.delete(pending.node.id);
        this.#nodeParent.delete(pending.node.id);
      }
    }
    for (const record of records) {
      this.#pendingNodes.set(record.shape.id, {
        node: record.node,
        parentId: record.parentId,
        index: record.index,
      });
      this.#nodeOrder.set(record.node.id, record.index);
      this.#nodeParent.set(record.node.id, record.parentId);
    }
  }

  /** Импортирует дерево контейнеров и откладывает загрузку узлов фигур. */
  importSceneNodes(nodes: SerializedNode) {
    this.indexSceneNodes(nodes);
    const strip = (node: SerializedNode): SerializedNode => ({
      ...node,
      children: node.children.flatMap((child) => {
        if (child.type === NodesTypes.SHAPE) {
          return [];
        }
        return [strip(child)];
      }),
    });
    this.importSnapshot(
      JSON.stringify({ version: 2, shapes: [], nodes: strip(nodes) }),
    );
  }

  /**
   * Восстанавливает фигуры страницы и добавляет их в граф сцены.
   *
   * @param raw Сериализованное содержимое страницы.
   * @param isCurrent Проверка актуальности асинхронной операции.
   * @param overwrite Разрешает заменять уже загруженные фигуры.
   */
  async importChunk(raw: string, isCurrent = () => true, overwrite = false) {
    if (!isCurrent()) return;
    const input: unknown = JSON.parse(raw);
    await this.importChunkData(input, isCurrent, overwrite);
  }

  /**
   * Проверяет и восстанавливает уже разобранную страницу без повторной сериализации.
   * Сохраняет проверки входных данных и актуальности операции строкового импорта.
   *
   * @param input Данные страницы из внешнего источника.
   * @param isCurrent Проверка актуальности асинхронной операции.
   * @param overwrite Разрешает заменять уже загруженные фигуры.
   */
  async importChunkData(
    input: unknown,
    isCurrent = () => true,
    overwrite = false,
  ) {
    if (!isCurrent()) return;
    if (!isMapChunkBody(input)) throw new Error('Invalid chunk data');

    const records = input as unknown as SerializedChunkShape[];
    const incoming = records.filter(
      (record) => overwrite || !this.shapes.has(record.shape.id),
    );
    if (!incoming.length) return;
    const orphan = incoming.find((record) => !this.nodes.has(record.parentId));
    if (orphan)
      throw new Error(
        `Не найден контейнер ${orphan.parentId} для фигуры ${orphan.shape.id}`,
      );
    const restored = this.#deserializeShapes(
      incoming.map((record) => record.shape as unknown as SerializedShape),
    );
    await Promise.all([...restored.values()].map((shape) => shape.whenReady()));
    if (!isCurrent()) return;

    for (const record of incoming) {
      if (this.shapes.has(record.shape.id) && !overwrite) continue;
      this.#pendingNodes.set(record.shape.id, {
        node: record.node,
        parentId: record.parentId,
        index: record.index,
      });
      this.#nodeOrder.set(record.node.id, record.index);
      this.#nodeParent.set(record.node.id, record.parentId);
    }

    const parents = new Set<GraphNode>();
    for (const [id, shape] of restored) {
      if (this.shapes.has(id) && !overwrite) continue;
      const pending = this.#pendingNodes.get(id);
      if (!pending) continue;
      const parent = this.nodes.get(pending.parentId);
      if (!parent) continue;
      const previous = this.nodes.get(pending.node.id);
      previous?.parent?.removeChild(pending.node.id);
      this.shapes.set(id, shape);
      const node = this.#deserializeNode(pending.node);
      node.zIndex = pending.node.zIndex;
      node.parent = parent;
      this.nodes.set(node.id, node);
      parent.children.push(node);
      this.#nodeOrder.set(node.id, pending.index);
      this.#nodeParent.set(node.id, pending.parentId);
      parents.add(parent);
    }
    if (!parents.size) return;
    for (const parent of parents)
      parent.children.sort(
        (a, b) =>
          (this.#nodeOrder.get(a.id) ?? a.zIndex) -
          (this.#nodeOrder.get(b.id) ?? b.zIndex),
      );

    if (!overwrite) this.#streamVersion += 1;
    this.graphVersion.update((value) => value + 1);
  }

  /** Сериализует все фигуры или только фигуры из указанного набора. */
  exportShapes(ids?: ReadonlySet<string>) {
    const shapes = ids
      ? [...ids].flatMap((id) => {
          const shape = this.shapes.get(id);
          return shape ? [shape] : [];
        })
      : [...this.shapes.values()];
    return shapes.map((shape) => this.#serializeShape(shape));
  }

  /** Снимает только указанные фигуры с их положением в графе для локальной истории жеста. */
  exportShapeRecords(ids: ReadonlySet<string>): SerializedChunkShape[] {
    const metadata = new Map<string, ShapeNode>();
    for (const node of this.nodes.values())
      if (node instanceof ShapeNode && ids.has(node.shape.id))
        metadata.set(node.shape.id, node);
    return this.exportShapes(ids).flatMap((shape) => {
      const node = metadata.get(shape.id);
      if (!node?.parent) return [];
      const record: SerializedChunkShape = {
        shape,
        parentId: node.parent.id,
        index: node.parent.children.indexOf(node),
        bounds: { ...node.shape.getBounds() },
        node: {
          id: node.id,
          type: NodesTypes.SHAPE,
          shapeId: shape.id,
          visible: node.visible,
          locked: node.locked,
          isDirty: node.isDirty,
          zIndex: node.zIndex,
          children: [],
        },
      };
      return [record];
    });
  }

  /** Сериализует граф вместе с узлами фигур. */
  exportNodes() {
    return this.#serializeNode(this.nodesRoot());
  }

  /**
   * Фиксирует новый порядок после явного перемещения дочерних узлов пользователем.
   * Загрузка части сцены не должна менять сохранённые индексы остальных контейнеров.
   */
  rememberChildOrder(parent: GraphNode) {
    parent.children.forEach((child, index) => {
      this.#nodeOrder.set(child.id, index);
      this.#nodeParent.set(child.id, parent.id);
    });
  }

  /** Сериализует описание контейнеров без загруженных узлов фигур. */
  exportManifestNodes(): SerializedNode {
    const serialize = (node: GraphNode, childIndex = 0): SerializedNode => {
      const children = node.children
        .filter((child) => !(child instanceof ShapeNode))
        .map((child, index) => {
          const stableIndex =
            this.#nodeParent.get(child.id) === node.id
              ? (this.#nodeOrder.get(child.id) ?? index)
              : index;
          this.#nodeOrder.set(child.id, stableIndex);
          this.#nodeParent.set(child.id, node.id);
          return serialize(child, stableIndex);
        });
      const base = {
        id: node.id,
        visible: node.visible,
        locked: node.locked,
        isDirty: node.isDirty,
        zIndex: node.zIndex,
        childIndex,
        children,
      };
      if (node.type === NodesTypes.LAYER)
        return {
          ...base,
          type: NodesTypes.LAYER,
          layerData: (node as LayerNode).layerData,
        };
      return node.type === NodesTypes.GROUP
        ? { ...base, type: NodesTypes.GROUP }
        : { ...base, type: NodesTypes.GROUP };
    };
    return serialize(this.nodesRoot());
  }

  /** Удаляет фигуры страницы из дерева и индексов в памяти. */
  releaseChunk(ids: ReadonlySet<string>) {
    for (const node of this.nodes.values()) {
      if (!(node instanceof ShapeNode) || !ids.has(node.shape.id)) continue;
      node.parent?.removeChild(node.id);
      this.nodes.delete(node.id);
      this.shapes.delete(node.shape.id);
    }
    this.#streamVersion += 1;
    this.graphVersion.update((value) => value + 1);
  }

  nodesRoot = signal<GraphNode>(new LayerNode({}));
  graphVersion = signal(0);
  nodes = new Map<string, GraphNode>();

  shapes = new Map<string, Shape>();

  activeNodeId = signal<string | null>(null);

  /** Добавляет восстановленную фигуру в хранилище сцены. */
  addShape(shapeId: string, shape: Shape) {
    this.shapes.set(shapeId, shape);
  }

  /** Восстанавливает граф и фигуры из локального хранилища браузера. */
  loadFromStorage() {
    const serializedShapes = this.#safeParse<SerializedShape[]>(
      localStorage.getItem(BROWSER_STORAGE_KEYS.local.workshop.shapes),
      [],
    );
    const serializedNodes = this.#safeParse<SerializedNode | null>(
      localStorage.getItem(BROWSER_STORAGE_KEYS.local.workshop.nodes),
      null,
    );

    this.shapes = this.#deserializeShapes(serializedShapes);

    const rootNode = serializedNodes
      ? this.#deserializeNode(serializedNodes)
      : new LayerNode({});

    this.nodes.clear();
    this.#registerNodeRecursive(rootNode);
    this.nodesRoot.set(rootNode);

    if (this.nodes.has(rootNode.id)) {
      this.activeNodeId.set(rootNode.id);
      return;
    }

    this.activeNodeId.set(null);
  }

  /** Сохраняет сцену локально или передаёт сохранение владельцу черновика. */
  saveToStorage() {
    if (this.persistRemoteDraft) {
      this.persistRemoteDraft();
      return;
    }

    const shapes = Array.from(this.shapes.values()).map((shape) =>
      this.#serializeShape(shape),
    );
    const nodes = this.#serializeNode(this.nodesRoot());

    localStorage.setItem(
      BROWSER_STORAGE_KEYS.local.workshop.shapes,
      JSON.stringify(shapes),
    );
    localStorage.setItem(
      BROWSER_STORAGE_KEYS.local.workshop.nodes,
      JSON.stringify(nodes),
    );
  }

  /** Создаёт сериализованный снимок текущей сцены для истории изменений. */
  exportSnapshot(): string {
    const snapshot: WorkshopSnapshot = {
      version: 2,
      shapes: Array.from(this.shapes.values()).map((shape) =>
        this.#serializeShape(shape),
      ),
      nodes: this.#serializeNode(this.nodesRoot()),
    };
    return JSON.stringify(snapshot);
  }

  /** Восстанавливает сцену из снимка и синхронизирует локальное хранилище. */
  importSnapshot(raw: string) {
    const snapshot = JSON.parse(raw) as WorkshopSnapshot;
    if (
      (snapshot.version !== 1 && snapshot.version !== 2) ||
      !snapshot.nodes ||
      !snapshot.shapes
    ) {
      throw new Error('Unsupported map format');
    }

    this.indexSceneNodes(snapshot.nodes);
    this.shapes = this.#deserializeShapes(snapshot.shapes);
    for (const id of this.shapes.keys()) this.deletedShapeIds.delete(id);
    const root = this.#deserializeNode(snapshot.nodes);
    this.nodes.clear();
    this.#registerNodeRecursive(root);
    this.nodesRoot.set(root);
    this.activeNodeId.set(root.id);
    this.graphVersion.update((version) => version + 1);

    this.saveToStorage();
  }

  /** Преобразует узел графа в сериализуемую запись с дочерними узлами. */
  #serializeNode(node: GraphNode, childIndex = 0): SerializedNode {
    const children = node.children
      .filter(
        (child) =>
          !(child instanceof ShapeNode) || this.shapes.has(child.shape.id),
      )
      .map((child, index) => this.#serializeNode(child, index));
    const baseNode = {
      id: node.id,
      type: node.type,
      visible: node.visible,
      locked: node.locked,
      isDirty: node.isDirty,
      zIndex: node.zIndex,
      childIndex,
      children,
    };

    switch (node.type) {
      case NodesTypes.LAYER:
        return {
          ...baseNode,
          type: NodesTypes.LAYER,
          layerData: (node as LayerNode).layerData,
        };
      case NodesTypes.SHAPE:
        return {
          ...baseNode,
          type: NodesTypes.SHAPE,
          shapeId: (node as ShapeNode).shape.id,
        };
      case NodesTypes.GROUP:
      default:
        return {
          ...baseNode,
          type: NodesTypes.GROUP,
        };
    }
  }

  /** Восстанавливает узел графа и рекурсивно добавляет его потомков. */
  #deserializeNode(node: SerializedNode): GraphNode {
    let graphNode: GraphNode;

    switch (node.type) {
      case NodesTypes.LAYER:
        graphNode = new LayerNode(node.layerData);
        break;
      case NodesTypes.SHAPE:
        graphNode = new ShapeNode(
          this.shapes.get(node.shapeId) ??
            new RectangleShape({
              x: 0,
              y: 0,
              width: 0,
              height: 0,
              fillColor: '#00000000',
              strokeColor: '#000',
              opacity: 1,
              strokeWidth: 1,
            }),
        );
        break;
      case NodesTypes.GROUP:
      default:
        graphNode = new GroupNode();
        break;
    }

    this.#setReadonlyId(graphNode, node.id);
    graphNode.visible = node.visible;
    graphNode.locked = node.locked ?? false;
    graphNode.isDirty = node.isDirty;
    graphNode.zIndex = node.zIndex;

    for (const child of node.children) {
      graphNode.addChild(this.#deserializeNode(child));
    }

    return graphNode;
  }

  /** Преобразует фигуру в формат хранения с полями её конкретного типа. */
  #serializeShape(shape: Shape): SerializedShape {
    const baseShape = {
      id: shape.id,
      objectId: shape.objectId,
      erasures: shape.erasures,
      name: shape.name,
      type: shape.type,
      strokeColor: shape.strokeColor,
      opacity: shape.opacity,
      strokeWidth: shape.strokeWidth,
      selected: shape.selected,
      layerId: shape.layerId,
      shadowColor: shape.shadowColor,
      shadowBlur: shape.shadowBlur,
      shadowOffsetX: shape.shadowOffsetX,
      shadowOffsetY: shape.shadowOffsetY,
      minZoom: shape.minZoom,
      maxZoom: Number.isFinite(shape.maxZoom ?? Infinity)
        ? shape.maxZoom
        : undefined,
      mapObjectType: shape.mapObjectType,
    };

    switch (shape.type) {
      case ShapesTypes.TEXT: {
        const text = shape as Text;
        return {
          ...baseShape,
          type: ShapesTypes.TEXT,
          text: text.text,
          x: text.x,
          y: text.y,
          fontSize: text.fontSize,
          fontFamily: text.fontFamily,
          fillColor: text.fillColor,
        };
      }

      case ShapesTypes.STAMP: {
        const stamp = shape as StampShape;
        return {
          ...baseShape,
          type: ShapesTypes.STAMP,
          textureId: stamp.textureId,
          textureUrl: stamp.textureUrl,
          instances: stamp.instances,
        };
      }

      case ShapesTypes.LINE:
        return {
          ...baseShape,
          type: ShapesTypes.LINE,
          points: (shape as Line).points,
        };

      case ShapesTypes.RECTANGLE:
        return {
          ...baseShape,
          type: ShapesTypes.RECTANGLE,
          x: (shape as Rectangle).x,
          y: (shape as Rectangle).y,
          width: (shape as Rectangle).width,
          height: (shape as Rectangle).height,
          fillColor: (shape as Rectangle).fillColor,
        };

      case ShapesTypes.TEXTURE: {
        const texture = shape as TextureStroke;
        return {
          ...baseShape,
          type: ShapesTypes.TEXTURE,
          points: texture.points,
          textureId: texture.textureId,
          textureUrl: texture.textureUrl,
          textureScale: texture.textureScale,
          textureRotation: texture.textureRotation,
          textureColor: texture.textureColor,
        };
      }

      default:
        throw new Error(`Unsupported shape type: ${shape.type}`);
    }
  }

  /** Восстанавливает коллекцию фигур из сериализованных записей. */
  #deserializeShapes(shapes: SerializedShape[]) {
    const shapesMap = new Map<string, Shape>();

    for (const record of shapes) {
      const restored = restoreSerializedShape(record);
      shapesMap.set(restored.id, restored);
    }

    return shapesMap;
  }

  /** Регистрирует узел и всех его потомков в общем индексе графа. */
  #registerNodeRecursive(node: GraphNode) {
    this.nodes.set(node.id, node);

    for (const child of node.children) {
      this.#registerNodeRecursive(child);
    }
  }

  /** Читает JSON из хранилища и возвращает запасное значение при ошибке. */
  #safeParse<T>(raw: string | null, fallback: T): T {
    if (!raw) return fallback;

    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }

  /** Назначает идентификатор узлу и запрещает его обычное изменение. */
  #setReadonlyId(target: { id: string }, id: string) {
    Object.defineProperty(target, 'id', {
      value: id,
      writable: false,
      configurable: true,
    });
  }

  /** Удаляет локальную сцену и создаёт пустой корневой слой. */
  clearStorage(): void {
    localStorage.removeItem(BROWSER_STORAGE_KEYS.local.workshop.shapes);
    localStorage.removeItem(BROWSER_STORAGE_KEYS.local.workshop.nodes);

    this.deletedShapeIds.clear();
    this.#pendingNodes.clear();
    this.#nodeOrder.clear();
    this.#nodeParent.clear();
    this.sceneBounds = null;
    this.shapes.clear();
    this.nodes.clear();

    const rootNode = new LayerNode({});
    this.nodes.set(rootNode.id, rootNode);
    this.nodesRoot.set(rootNode);
    this.activeNodeId.set(rootNode.id);
    this.graphVersion.update((version) => version + 1);
  }

  /** Создаёт тестовые фигуры в памяти для ручной проверки производительности. */
  generateRandomShapesInMemory(count = 10_000) {
    // очищаем текущие данные
    this.shapes.clear();
    this.nodes.clear();

    const rootBase = new LayerNode({});
    const mainLayer = new LayerNode({});
    rootBase.children.push(mainLayer);

    this.#setReadonlyId(mainLayer, 'root-layer');
    this.nodes.set(mainLayer.id, mainLayer);

    const canvasWidth = 1920;
    const canvasHeight = 1080;

    for (let i = 0; i < count; i++) {
      const id = `shape_${i}`;
      const isRect = true;

      let shape: Shape;

      if (isRect) {
        shape = new RectangleShape({
          x: Math.random() * canvasWidth,
          y: Math.random() * canvasHeight,
          width: 10 + Math.random() * 40,
          height: 10 + Math.random() * 40,
          fillColor:
            '#' +
            Math.floor(Math.random() * 16777215)
              .toString(16)
              .padStart(6, '0'),
          strokeColor: '#000',
          opacity: 1,
          strokeWidth: 1,
          layerId: mainLayer.id,
        });
      } else {
        shape = new LineShape({
          points: [
            { x: Math.random() * canvasWidth, y: Math.random() * canvasHeight },
            { x: Math.random() * canvasWidth, y: Math.random() * canvasHeight },
          ],
          strokeColor: '#000',
          opacity: 1,
          strokeWidth: 1,
          layerId: mainLayer.id,
        });
      }

      this.#setReadonlyId(shape, id);
      this.shapes.set(id, shape);

      const node = new ShapeNode(shape);
      this.#setReadonlyId(node, `node_${id}`);
      mainLayer.addChild(node);
      this.nodes.set(node.id, node);
    }

    this.nodesRoot.set(rootBase);
    this.activeNodeId.set(mainLayer.id);
    this.graphVersion.update((v) => v + 1);
  }
}
