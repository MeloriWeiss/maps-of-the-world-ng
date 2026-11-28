import type { PublishedConsent } from '@wm/shared/legal';

/** Предлагает читаемую версию на текущую дату, не совпадающую с загруженными редакциями. */
export function suggestDocumentVersion(
  history: readonly PublishedConsent[],
  date = new Date(),
): string {
  const prefix = date.toISOString().slice(0, 10);
  const revisions = history
    .map((document) =>
      document.version.startsWith(`${prefix}.`)
        ? Number(document.version.slice(prefix.length + 1))
        : 0,
    )
    .filter(Number.isSafeInteger);
  return `${prefix}.${Math.max(0, ...revisions) + 1}`;
}
