import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, PrismaMainService } from '@wm/api/database-main';
import { NEWS_LIMITS } from '@wm/shared/news';
import type { NewsIdentity } from '../interfaces/news-identity';
import type {
  AdminNewsQueryDto,
  NewsDraftDto,
  NewsPageDto,
} from '../dto/news.dto';
import { newsTransaction } from '../utils/news-transaction';

const PREVIEW_SELECT = {
  id: true,
  title: true,
  slug: true,
  summary: true,
  publishedAt: true,
} satisfies Prisma.NewsSelect;

/** Координирует постоянную ленту, публикации и идемпотентные открытия новостей. */
@Injectable()
export class NewsService {
  constructor(private readonly prisma: PrismaMainService) {}

  /** Прочитанные публикации остаются в выдаче; непрочитанные считаются по всей ленте. */
  async list(query: NewsPageDto, identity: NewsIdentity) {
    const where = {
      active: true,
      publishedAt: { not: null },
    } satisfies Prisma.NewsWhereInput;
    const [items, total, unreadCount] = await this.prisma.$transaction([
      this.prisma.news.findMany({
        where,
        orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * NEWS_LIMITS.pageSize,
        take: NEWS_LIMITS.pageSize,
        select: {
          ...PREVIEW_SELECT,
          views: {
            where: { viewerKey: identity.viewerKey },
            select: { id: true },
            take: 1,
          },
        },
      }),
      this.prisma.news.count({ where }),
      this.prisma.news.count({
        where: { ...where, views: { none: { viewerKey: identity.viewerKey } } },
      }),
    ]);

    return {
      items: items.map(({ views, ...item }) => ({
        ...item,
        read: views.length > 0,
      })),
      total,
      unreadCount,
      page: query.page,
      pageSize: NEWS_LIMITS.pageSize,
    };
  }

  /** Чтение текста само по себе не увеличивает статистику: это делает отдельный POST. */
  async article(slug: string, identity: NewsIdentity) {
    const article = await this.prisma.news.findFirst({
      where: { slug, active: true, publishedAt: { not: null } },
      select: {
        ...PREVIEW_SELECT,
        body: true,
        views: {
          where: { viewerKey: identity.viewerKey },
          select: { id: true },
          take: 1,
        },
      },
    });
    if (!article) throw new NotFoundException('Новость не найдена.');

    const { views, ...item } = article;
    return { ...item, read: views.length > 0 };
  }

  /** Один просмотр на аккаунт либо гостевой браузер, включая параллельные запросы. */
  async recordView(id: string, identity: NewsIdentity) {
    await newsTransaction(this.prisma, async (tx) => {
      const article = await tx.news.findFirst({
        where: { id, active: true, publishedAt: { not: null } },
        select: { id: true },
      });
      if (!article) throw new NotFoundException('Новость не найдена.');

      await tx.newsView.createMany({
        data: [{ newsId: id, ...identity }],
        skipDuplicates: true,
      });
    });
    return { read: true };
  }

  async adminList(query: AdminNewsQueryDto) {
    const where: Prisma.NewsWhereInput = {
      ...(query.search?.trim()
        ? { title: { contains: query.search.trim(), mode: 'insensitive' } }
        : {}),
      ...(query.status === 'draft' ? { publishedAt: null } : {}),
      ...(query.status === 'active' ? { active: true } : {}),
      ...(query.status === 'inactive'
        ? { active: false, publishedAt: { not: null } }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.news.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * NEWS_LIMITS.pageSize,
        take: NEWS_LIMITS.pageSize,
      }),
      this.prisma.news.count({ where }),
    ]);
    const counts = await this.#counts(items.map((item) => item.id));

    return {
      items: items.map((item) => ({
        ...item,
        views: counts.get(item.id) ?? { total: 0, accounts: 0, guests: 0 },
      })),
      total,
      page: query.page,
      pageSize: NEWS_LIMITS.pageSize,
      unreadCount: 0,
    };
  }

  async details(id: string) {
    const item = await this.prisma.news.findUnique({ where: { id } });
    if (!item) throw new NotFoundException('Новость не найдена.');

    const counts = await this.#counts([id]);
    return {
      ...item,
      views: counts.get(id) ?? { total: 0, accounts: 0, guests: 0 },
    };
  }

  async create(dto: NewsDraftDto) {
    try {
      const item = await this.prisma.news.create({ data: dto });
      return this.details(item.id);
    } catch (error) {
      this.#rethrowConflict(error);
    }
  }

  /** После публикации разрешает правки текста, но сохраняет публичный адрес. */
  async update(id: string, dto: NewsDraftDto) {
    try {
      await newsTransaction(this.prisma, async (tx) => {
        const item = await tx.news.findUnique({ where: { id } });
        if (!item) throw new NotFoundException('Новость не найдена.');
        if (item.publishedAt && item.slug !== dto.slug)
          throw new ConflictException(
            'Адрес опубликованной новости нельзя изменить.',
          );

        await tx.news.update({ where: { id }, data: dto });
      });
      return this.details(id);
    } catch (error) {
      this.#rethrowConflict(error);
    }
  }

  async availability(id: string, active: boolean) {
    await newsTransaction(this.prisma, async (tx) => {
      const item = await tx.news.findUnique({ where: { id } });
      if (!item) throw new NotFoundException('Новость не найдена.');

      await tx.news.update({
        where: { id },
        data: {
          active,
          publishedAt: active
            ? (item.publishedAt ?? new Date())
            : item.publishedAt,
        },
      });
    });
    return this.details(id);
  }

  /** Агрегирует в БД, не загружая идентификаторы посетителей в административный ответ. */
  async #counts(ids: string[]) {
    const rows = await this.prisma.newsView.groupBy({
      by: ['newsId', 'authenticated'],
      where: { newsId: { in: ids } },
      _count: { _all: true },
    });
    const counts = new Map<
      string,
      { total: number; accounts: number; guests: number }
    >();
    for (const row of rows) {
      const item = counts.get(row.newsId) ?? {
        total: 0,
        accounts: 0,
        guests: 0,
      };
      item.total += row._count._all;
      if (row.authenticated) item.accounts += row._count._all;
      else item.guests += row._count._all;
      counts.set(row.newsId, item);
    }
    return counts;
  }

  #rethrowConflict(error: unknown): never {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    )
      throw new ConflictException('Этот адрес новости уже занят.');
    throw error;
  }
}
