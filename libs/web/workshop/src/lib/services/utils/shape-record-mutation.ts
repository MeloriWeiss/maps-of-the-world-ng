import type { SerializedChunkShape } from '../../interfaces/workshop-scene-graph-storage';
import type { SceneMutation } from '../scene-history';

/** Создаёт совместимую мутацию истории из снимков только преобразуемых фигур. */
export function shapeRecordMutation(
  before: readonly SerializedChunkShape[],
  after: readonly SerializedChunkShape[],
): SceneMutation {
  const current = new Map(after.map((record) => [record.shape.id, record]));
  const mutation: SceneMutation = { shapes: [], nodes: [] };
  for (const previous of before) {
    const next = current.get(previous.shape.id);
    if (JSON.stringify(previous) === JSON.stringify(next)) continue;
    mutation.shapes.push({
      id: previous.shape.id,
      before: previous.shape,
      after: next?.shape ?? null,
      beforeBounds: previous.bounds ?? null,
      afterBounds: next?.bounds ?? null,
    });
    mutation.nodes.push({
      id: previous.node.id,
      before: {
        node: previous.node,
        parent: previous.parentId,
        index: previous.index,
      },
      after: next
        ? { node: next.node, parent: next.parentId, index: next.index }
        : null,
    });
  }
  return mutation;
}
