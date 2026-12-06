import { WORKSHOP_RENDERING } from '../consts/workshop-rendering';

/**
 * Исполняет подготовку изображения короткими порциями вне кадра камеры.
 * Отмена закрывает генератор, включая его finally, и освобождает незавершённый тайл.
 * Одна операция генератора неделима: очередь не может прервать отдельный Canvas API вызов.
 */
export class RenderTaskQueue {
  #timer: ReturnType<typeof setTimeout> | null = null;
  #task: Generator<void, void, unknown> | null = null;

  /** Заменяет устаревшую работу; задержка позволяет дождаться остановки камеры. */
  replace(
    task: Generator<void, void, unknown>,
    delayMs: number,
    progress: () => void,
  ) {
    this.cancel();
    this.#task = task;
    this.#timer = setTimeout(() => this.#run(progress), delayMs);
  }

  /** Останавливает таймер и освобождает состояние прерванной подготовки. */
  cancel() {
    if (this.#timer !== null) clearTimeout(this.#timer);
    this.#timer = null;
    this.#task?.return(undefined);
    this.#task = null;
  }

  #run(progress: () => void) {
    this.#timer = null;
    const task = this.#task;
    if (!task) return;

    const deadline = performance.now() + WORKSHOP_RENDERING.workSliceMs;
    try {
      do {
        if (task.next().done) {
          this.#task = null;
          progress();
          return;
        }
      } while (performance.now() < deadline);
    } catch (error) {
      this.cancel();
      throw error;
    }

    progress();
    this.#timer = setTimeout(
      () => this.#run(progress),
      WORKSHOP_RENDERING.workIntervalMs,
    );
  }
}
