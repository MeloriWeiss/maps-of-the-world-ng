import {
  SceneDraftRepository,
  NewSceneMutation,
} from './scene-draft.repository';
import { SceneMutation } from './scene-history';
import { captureSceneOperation } from './scene-operation-mutations';

interface PendingOperation {
  id: string;
  mutations: NewSceneMutation[];
}

/**
 * Сохраняет завершённые операции редактора в локальном журнале.
 *
 * Записи IndexedDB выполняются последовательно для документа, чтобы сохранить
 * порядок изменений и корректно восстановить состояние после перезагрузки.
 */
export class SceneOperationJournal {
  readonly #repository = new SceneDraftRepository();
  #documentKey: Promise<string> | null = null;
  #createDocument: (() => Promise<string>) | null = null;
  #pending: PendingOperation[] = [];
  #draining: Promise<void> | null = null;
  #error: unknown = null;
  #closed = false;

  constructor(readonly onError: (error: unknown) => void) {}

  /** Показывает, остались ли операции, ещё не записанные в IndexedDB. */
  hasPendingWrites(): boolean {
    return (
      this.#pending.length > 0 ||
      this.#draining !== null ||
      this.#error !== null
    );
  }

  /** Настраивает журнал; локальный документ создаётся при первой записи или сохранении. */
  activate(
    accountId: number,
    mapId: number | undefined,
    revision: number,
    confirmDiscard: () => Promise<boolean>,
  ) {
    this.#createDocument = () =>
      this.#repository
        .createDocument(accountId, mapId, revision, confirmDiscard)
        .then((document) => document.documentKey);
  }

  /** Выделяет единственный локальный слот только для реально редактируемой карты. */
  #ensureDocument(): Promise<string> {
    if (this.#documentKey) return this.#documentKey;
    if (!this.#createDocument) {
      return Promise.reject(new Error('Local scene journal is not active'));
    }
    this.#documentKey = this.#createDocument().catch((error: unknown) => {
      this.#documentKey = null;
      throw error;
    });
    return this.#documentKey;
  }

  /** Добавляет завершённую операцию в очередь последовательной записи. */
  capture(mutation: SceneMutation, direction: 'undo' | 'redo') {
    if (this.#closed) return;
    const mutations = captureSceneOperation(mutation, direction);
    if (!mutations.length) return;
    this.#pending.push({ id: crypto.randomUUID(), mutations });
    void this.#drain().catch((error) => this.onError(error));
  }

  /** Останавливает очередь и удаляет только этот черновик после подтверждённого отказа от работы. */
  async discard() {
    this.#closed = true;
    this.#pending = [];
    await this.#draining?.catch(() => undefined);
    const documentKey = await this.#documentKey?.catch(() => null);
    if (documentKey) await this.#repository.discardDocument(documentKey);
  }

  /** Дожидается записи очереди и возвращает последний сохранённый номер операции. */
  async flush(): Promise<number> {
    await this.#drain();
    const documentKey = await this.#ensureDocument();
    return this.#repository.withWriter(documentKey, (token) =>
      this.#repository.flush(token),
    );
  }

  /** Связывает активный локальный документ с идентификатором карты. */
  async bindMap(mapId: number) {
    const documentKey = await this.#ensureDocument();
    await this.#repository.withWriter(documentKey, (token) =>
      this.#repository.bindMap(token, mapId),
    );
  }

  /** Подтверждает публикацию локальных изменений на сервере. */
  async acknowledge(input: {
    serverCommitId: string;
    expectedRevision: number;
    publishedRevision: number;
    cutSeq: number;
  }) {
    const documentKey = await this.#ensureDocument();
    await this.#repository.withWriter(documentKey, (token) =>
      this.#repository.acknowledgeLegacyPublication(token, input),
    );
  }

  /** Последовательно записывает ожидающие операции и сохраняет порядок журнала. */
  async #drain(): Promise<void> {
    if (this.#draining) {
      await this.#draining;
      if (this.#pending.length) await this.#drain();
      return;
    }

    if (this.#error) this.#error = null;
    const run = async () => {
      const documentKey = await this.#ensureDocument();
      await this.#repository.withWriter(documentKey, async (token) => {
        while (this.#pending.length) {
          const operation = this.#pending[0];

          async function* records() {
            for (const mutation of operation.mutations) yield mutation;
          }
          await this.#repository.appendOperation(
            token,
            operation.id,
            operation.mutations.length,
            records(),
          );
          this.#pending.shift();
        }
      });
    };

    const task = run();
    this.#draining = task;
    try {
      await task;
    } catch (error) {
      this.#error = error;
      throw error;
    } finally {
      if (this.#draining === task) this.#draining = null;
    }
  }
}
