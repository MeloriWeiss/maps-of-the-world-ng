import type { Prisma } from '@wm/api/database-main';

/** Владелец может копировать свою карту, остальным нужна видимая публикация с разрешением. */
export function copyableMapAccess(accountId: number): Prisma.MapWhereInput {
  return {
    OR: [
      { accountId },
      { isPublished: true, isHidden: false, allowCopy: true },
    ],
  };
}
