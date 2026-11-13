/** Физическое освобождение места не срочно: выполняется раз в час и при старте API. */
export const TEXTURE_CLEANUP_INTERVAL_MS = 60 * 60_000;
export const TEXTURE_CLEANUP_GRACE_MS = 5 * 60_000;
export const TEXTURE_CLEANUP_BATCH_SIZE = 20;
