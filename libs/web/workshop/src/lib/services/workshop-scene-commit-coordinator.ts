import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { isMapSceneHeaderV4, MapSceneHeaderV4 } from '@wm/shared/workshop';
import { PreparedSceneCommit } from './scene-commit.types';
import { WorkshopSceneDraftStore } from './workshop-scene-draft.store';
import { SceneBundleCodec } from './scene-bundle-codec';
import { createSceneBundleBatches } from './utils/scene-bundle-batches';

interface CommitStatus {
  id: string;
  status: string;
  revision?: number;
}

/** Координирует подготовку, загрузку и публикацию коммита сцены. */
@Injectable({ providedIn: 'root' })
export class WorkshopSceneCommitCoordinator {
  #http = inject(HttpClient);
  #store = new WorkshopSceneDraftStore();

  /** Возвращает локальный коммит, ожидающий отправки на сервер. */
  pending(accountId: number, mapId: number) {
    return this.#store.readCommit(accountId, mapId);
  }

  /** Сохраняет подготовленный коммит для последующей отправки или повтора. */
  prepare(commit: PreparedSceneCommit) {
    return this.#store.writeCommit(commit);
  }

  /** Удаляет локальную копию коммита после подтверждения сохранения. */
  acknowledge(commit: PreparedSceneCommit) {
    return this.#store.removeCommit(commit.accountId, commit.mapId);
  }

  /**
   * Загружает пакеты сцены и завершает публикацию коммита на сервере.
   *
   * При повторном вызове продолжает незавершённый коммит по его ключу
   * идемпотентности и сообщает прогресс между этапами загрузки.
   *
   * @param commit Подготовленные данные сцены для публикации.
   * @param progress Колбэк для обновления прогресса сохранения.
   * @returns Сохранённая сцена и идентификатор серверного коммита.
   */
  async publish(
    commit: PreparedSceneCommit,
    progress: (value: number) => void,
  ): Promise<{
    scene: MapSceneHeaderV4 & { revision: number };
    serverCommitId: string;
  }> {
    const start = await firstValueFrom(
      this.#http.post<CommitStatus>(`/api/maps/${commit.mapId}/scene-commits`, {
        idempotencyKey: commit.idempotencyKey,
        expectedRevision: commit.expectedRevision,
        ...(commit.sourceMapId !== undefined
          ? {
              sourceMapId: commit.sourceMapId,
              sourceRevision: commit.sourceRevision,
            }
          : {}),
      }),
    );
    const base = `/api/maps/${commit.mapId}/scene-commits/${start.id}`;
    if (start.status === 'expired') {
      const retry = { ...commit, idempotencyKey: crypto.randomUUID() };
      await this.prepare(retry);

      return this.publish(retry, progress);
    }

    let revision = start.revision;
    let saved: (MapSceneHeaderV4 & { revision: number }) | undefined;
    if (start.status !== 'committed') {
      if (start.status !== 'uploading') throw new Error('Map save is closed');

      if (commit.sourceMapId !== undefined) {
        let complete = false;
        while (!complete) {
          const batch = await firstValueFrom(
            this.#http.put<{ complete: boolean }>(`${base}/source-tiles`, {}),
          );
          complete = batch.complete;
        }
      }
      progress(25);
      let uploadedParts = 0;
      const totalParts = commit.pages.length + commit.tiles.length;
      for await (const bundle of createSceneBundleBatches(commit)) {
        const receipt = await firstValueFrom(
          this.#http.put<{ count: number; hash: string }>(
            `${base}/bundle`,
            bundle.file,
            { headers: { 'Content-Type': SceneBundleCodec.contentType } },
          ),
        );

        if (receipt.count !== bundle.count || receipt.hash !== bundle.hash)
          throw new Error('Сервер не подтвердил полный пакет карты');

        uploadedParts += bundle.count;
        progress(25 + Math.floor((uploadedParts / totalParts) * 70));
      }

      progress(95);
      const result = await firstValueFrom(
        this.#http.patch<{
          revision: number;
          scene: MapSceneHeaderV4 & { revision: number };
        }>(base, {
          ...(commit.replaceScene ? { replaceScene: true } : {}),
          header: JSON.stringify(commit.header),
          containers: commit.containers,
        }),
      );
      revision = result.revision;
      saved = result.scene;
    }

    if (revision === undefined) throw new Error('Map save has no revision');
    saved ??= await firstValueFrom(
      this.#http.get<MapSceneHeaderV4 & { revision: number }>(
        `/api/maps/${commit.mapId}/scene`,
      ),
    );
    if (!isMapSceneHeaderV4(saved) || saved.revision !== revision)
      throw new Error('Saved map revision could not be read');
    return { scene: saved, serverCommitId: start.id };
  }
}
