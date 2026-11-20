import type { SceneContainerChange } from '../scene-commit.types';

/** Сравнивает сохраняемые поля контейнера, игнорируя служебные поля API и порядок JSON-ключей. */
export function equalSceneContainers(
  current: SceneContainerChange,
  baseline: SceneContainerChange | undefined,
): boolean {
  return (
    baseline !== undefined &&
    current.id === baseline.id &&
    current.parentId === baseline.parentId &&
    current.kind === baseline.kind &&
    current.name === baseline.name &&
    current.visible === baseline.visible &&
    current.locked === baseline.locked &&
    current.orderKey === baseline.orderKey &&
    current.childIndex === baseline.childIndex &&
    Boolean(current.deleted) === Boolean(baseline.deleted)
  );
}
