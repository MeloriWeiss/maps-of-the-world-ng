import type { WorldBounds } from '@wm/shared/workshop';
import type { GraphNode } from '../nodes';
import type { Shape } from '../shapes';

/** Координаты и версия участка, который нужно растеризовать. */
export interface RenderTileDescriptor {
  key: string;
  level: number;
  zoom: number;
  rasterVersion: number;
  bounds: WorldBounds;
}

/** Готовое изображение участка сцены на одном уровне детализации. */
export interface RenderTile extends RenderTileDescriptor {
  canvas: HTMLCanvasElement;
}

/** Неизменяемые параметры одного запроса подготовки кадра. */
export interface SceneRenderRequest {
  root: GraphNode;
  viewport: WorldBounds;
  zoom: number;
  graphVersion: number;
  rasterVersion: number;
  cameraChanged: () => void;
  /** Сетевая загрузка планируется отдельно и не зависит от выполнения растеризации. */
  independentViewportLoading?: boolean;
  /** Число дополнительных колец растеризации; серверная загрузка имеет свой малый запас. */
  rasterPrefetchTiles?: number;
  /** Загружает геометрию с запасом, сохраняя проверку редактирования текущего экрана. */
  prepareViewport: (bounds: WorldBounds) => void;
  ready: (bounds: WorldBounds) => boolean;
  redraw: () => void;
}

/** Фигура с вычисленными границами и порядком наложения. */
export interface IndexedRenderShape {
  shape: Shape;
  bounds: WorldBounds;
  order: number;
}
