import * as bcrypt from 'bcrypt';
import type { PrismaClient } from '../../generated/prisma/client';
import { SEED_PASSWORD } from '../seed/users';
import { TEXTURE_IMPORT_PROFILE } from './consts';

/**
 * Создаёт обычный dev-профиль или возвращает ранее созданный импортером.
 * Совпадение email/username с посторонним аккаунтом — ошибка, не повод менять
 * его пароль, роль, статус или присваивать ему библиотеку.
 */
export async function ensureTextureImportProfile(prisma: PrismaClient) {
  const profile = TEXTURE_IMPORT_PROFILE;
  const existing = await prisma.user.findMany({
    where: { OR: [{ email: profile.email }, { username: profile.username }] },
    include: { personalAccount: true },
  });
  if (existing.length) {
    const user = existing[0];
    if (
      existing.length !== 1 ||
      user.email !== profile.email ||
      user.username !== profile.username ||
      user.role !== 'USER' ||
      user.status !== 'ACTIVE' ||
      user.personalAccount?.bio !== profile.bio
    ) {
      throw new Error(
        'Email или username библиотеки занят другим либо изменённым аккаунтом',
      );
    }
    return user.personalAccount.id;
  }
  const user = await prisma.user.create({
    data: {
      email: profile.email,
      username: profile.username,
      passwordHash: await bcrypt.hash(SEED_PASSWORD, 10),
      role: 'USER',
      status: 'ACTIVE',
      personalAccount: {
        create: { nickname: profile.nickname, bio: profile.bio },
      },
    },
    include: { personalAccount: true },
  });
  if (!user.personalAccount)
    throw new Error('Не удалось создать профиль библиотеки');
  return user.personalAccount.id;
}
