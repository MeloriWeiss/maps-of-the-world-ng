import { SCENE_SAVE_LIMITS } from '../../consts/scene-save';
import type {
  PreparedSceneCommit,
  SceneBundleUpload,
} from '../scene-commit.types';
import { SceneBundleCodec } from '../scene-bundle-codec';

const encoder = new TextEncoder();

/**
 * Последовательно кодирует страницы и PNG в ограниченные по размеру пакеты.
 *
 * Каждый пакет имеет собственную цепочку контрольных сумм. Все пакеты принадлежат
 * одному коммиту: его публикация разрешена только после подтверждения каждого пакета.
 * В памяти одновременно собирается один пакет, а не бинарный буфер всего мира.
 */
export async function* createSceneBundleBatches(
  commit: PreparedSceneCommit,
): AsyncGenerator<SceneBundleUpload> {
  let parts: BlobPart[] = [SceneBundleCodec.magic];
  let hash = await SceneBundleCodec.initialHash();
  let count = 0;
  let payloadBytes = 0;

  const finish = (): SceneBundleUpload => ({
    file: new Blob(
      [...parts, SceneBundleCodec.terminal(count, payloadBytes, hash)],
      { type: SceneBundleCodec.contentType },
    ),
    hash: SceneBundleCodec.hashHex(hash),
    count,
  });

  for (const part of [...commit.pages, ...commit.tiles]) {
    const payload =
      part.kind === 'page'
        ? encoder.encode(part.body)
        : new Uint8Array(await part.png.arrayBuffer());

    if (
      count > 0 &&
      (payloadBytes + payload.byteLength >
        SCENE_SAVE_LIMITS.bundlePayloadBytes ||
        count >= SCENE_SAVE_LIMITS.bundleParts)
    ) {
      yield finish();
      parts = [SceneBundleCodec.magic];
      hash = await SceneBundleCodec.initialHash();
      count = 0;
      payloadBytes = 0;
    }

    const metadata: Parameters<typeof SceneBundleCodec.data>[0] =
      part.kind === 'page'
        ? {
            kind: part.kind,
            ordinal: count,
            partKey: `${part.cellX}:${part.cellY}:${part.pageId}`,
            cellX: part.cellX,
            cellY: part.cellY,
            pageId: part.pageId,
            minX: part.minX,
            minY: part.minY,
            maxX: part.maxX,
            maxY: part.maxY,
            deleted: part.deleted ?? false,
          }
        : {
            kind: part.kind,
            ordinal: count,
            partKey: `${part.level}:${part.x}:${part.y}`,
            level: part.level,
            x: part.x,
            y: part.y,
          };
    const frame = await SceneBundleCodec.data(metadata, payload, hash);
    parts.push(frame.bytes);
    hash = frame.hash;
    count++;
    payloadBytes += payload.byteLength;
  }

  if (count > 0) yield finish();
}
