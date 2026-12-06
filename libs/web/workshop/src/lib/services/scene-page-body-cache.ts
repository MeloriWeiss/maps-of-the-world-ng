import { WORKSHOP_STREAMING } from '../consts/workshop-streaming';

/**
 * Ограниченный LRU-кэш чистых серверных страниц текущей открытой сцены.
 * Выгрузка фигур освобождает граф, но возврат в недавнюю область не требует повторного HTTP.
 * Не содержит черновик; очищается при смене карты, а публикация обновляет изменённые страницы.
 */
export class ScenePageBodyCache {
  #bodies = new Map<string, string>();
  #bytes = 0;

  get(key: string) {
    const body = this.#bodies.get(key);
    if (body === undefined) return undefined;
    this.#bodies.delete(key);
    this.#bodies.set(key, body);
    return body;
  }

  put(key: string, body: string) {
    this.delete(key);
    const bytes = body.length * 2;
    if (bytes > WORKSHOP_STREAMING.pageBodyCacheBytes) return;
    this.#bodies.set(key, body);
    this.#bytes += bytes;
    while (this.#bytes > WORKSHOP_STREAMING.pageBodyCacheBytes) {
      const oldest = this.#bodies.keys().next().value;
      if (oldest === undefined) break;
      this.delete(oldest);
    }
  }

  delete(key: string) {
    const body = this.#bodies.get(key);
    if (body === undefined) return;
    this.#bytes -= body.length * 2;
    this.#bodies.delete(key);
  }

  clear() {
    this.#bodies.clear();
    this.#bytes = 0;
  }
}
