import type { MapScenePageDescriptor } from '@wm/shared/workshop';

/** Частичная страница: запись является фигурой, но не заменой полной страницы сохранения. */
export interface SceneGeometryItem {
  page: MapScenePageDescriptor;
  /** Исходный JSON сохраняет порядок полей контрольных подписей клиента. */
  record: string;
}

/** Ограниченный геометрический пакет из SQL; курсор продолжает ту же выборку. */
export interface SceneGeometryPacket {
  items: SceneGeometryItem[];
  nextCursor: string | null;
  candidateCount: number;
  recordCount: number;
}

/** Контейнеры родительских путей, возвращаемые вместе с геометрией. */
export interface SceneGeometryContainer {
  id: string;
  parentId: string | null;
  kind: string;
  name: string;
  visible: boolean;
  locked: boolean;
  orderKey: number;
  childIndex: number;
}
