import { ConflictException } from '@nestjs/common';
import { Prisma } from '@wm/api/database-main';

/** Единый порядок блокировок наборов сериализует копирование, загрузку и публикацию. */
export async function lockTexturePacks(
  tx: Prisma.TransactionClient,
  ids: readonly string[],
) {
  const ordered = [...new Set(ids)].sort();
  if (!ordered.length) return;
  await tx.$queryRaw(
    Prisma.sql`SELECT id FROM texture_packs WHERE id IN (${Prisma.join(ordered)}) ORDER BY id FOR UPDATE`,
  );
}

/** Удерживает файл до конца операции: очистка не сможет удалить его между проверкой и ссылкой. */
export async function lockTextureFile(
  tx: Prisma.TransactionClient,
  id: string,
) {
  const rows = await tx.$queryRaw<{ id: string }[]>(
    Prisma.sql`SELECT id FROM texture_files WHERE id = ${id} FOR UPDATE`,
  );
  if (!rows.length)
    throw new ConflictException('Файл изменился. Повторите операцию.');
}

/** Сериализует операции с содержимым, даже когда строка общего файла ещё не создана. */
export async function lockTextureHash(
  tx: Prisma.TransactionClient,
  sha256: string,
) {
  await tx.$executeRaw(
    Prisma.sql`SELECT pg_advisory_xact_lock(hashtextextended(${sha256}, 0))`,
  );
}
