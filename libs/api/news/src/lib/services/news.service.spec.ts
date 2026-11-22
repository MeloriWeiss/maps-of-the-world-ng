import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaMainService } from '@wm/api/database-main';
import { NewsService } from './news.service';

/** Проверяет правила ленты и публикаций на подменённом Prisma; реальная БД не используется. */
describe('News publication and readership', () => {
  const identity = { viewerKey: 'a'.repeat(64), authenticated: true };
  const id = '3b620d11-05a8-43bf-9eb3-9e7ac46fc632';
  const draft = {
    title: 'Update',
    slug: 'project-update',
    summary: 'Summary',
    body: 'Text',
  };
  const publishedAt = new Date('2026-11-22T12:00:00Z');
  const tables = {
    news: {
      findMany: jest.fn(),
      count: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    newsView: { createMany: jest.fn(), groupBy: jest.fn() },
  };
  const prisma = {
    ...tables,
    $transaction: jest.fn(
      (
        operation:
          | ((tx: typeof tables) => Promise<unknown>)
          | Promise<unknown>[],
      ) =>
        Array.isArray(operation) ? Promise.all(operation) : operation(tables),
    ),
  };
  let service: NewsService;

  beforeEach(async () => {
    jest.clearAllMocks();
    tables.newsView.groupBy.mockResolvedValue([]);
    const module = await Test.createTestingModule({
      providers: [
        NewsService,
        { provide: PrismaMainService, useValue: prisma },
      ],
    }).compile();
    service = module.get(NewsService);
  });

  it('retains read news in the public list and does not expose visitor keys', async () => {
    tables.news.findMany.mockResolvedValue([
      { id, ...draft, publishedAt, views: [{ id: 'view' }] },
    ]);
    tables.news.count.mockResolvedValueOnce(1).mockResolvedValueOnce(0);
    const page = await service.list({ page: 1 }, identity);
    expect(page.items[0]).toEqual(expect.objectContaining({ id, read: true }));
    expect(page.items[0]).not.toHaveProperty('views');
    expect(page.unreadCount).toBe(0);
    expect(tables.news.findMany.mock.calls[0][0].where).toEqual({
      active: true,
      publishedAt: { not: null },
    });
  });

  it('does not reveal unpublished articles or count their openings', async () => {
    tables.news.findFirst.mockResolvedValue(null);
    await expect(service.article(draft.slug, identity)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.recordView(id, identity)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(tables.newsView.createMany).not.toHaveBeenCalled();
  });

  it('uses the database unique constraint to ignore repeated openings', async () => {
    tables.news.findFirst.mockResolvedValue({ id });
    tables.newsView.createMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });
    await expect(service.recordView(id, identity)).resolves.toEqual({
      read: true,
    });
    await expect(service.recordView(id, identity)).resolves.toEqual({
      read: true,
    });
    expect(tables.newsView.createMany).toHaveBeenCalledWith({
      data: [{ newsId: id, ...identity }],
      skipDuplicates: true,
    });
  });

  it('preserves the public address after the first publication', async () => {
    tables.news.findUnique.mockResolvedValue({ id, ...draft, publishedAt });
    await expect(
      service.update(id, { ...draft, slug: 'changed' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tables.news.update).not.toHaveBeenCalled();
  });

  it('withdraws a publication without resetting its original date or view history', async () => {
    tables.news.findUnique.mockResolvedValue({
      id,
      ...draft,
      publishedAt,
      active: true,
    });
    await service.availability(id, false);
    expect(tables.news.update).toHaveBeenCalledWith({
      where: { id },
      data: { active: false, publishedAt },
    });
    expect(tables.newsView.createMany).not.toHaveBeenCalled();
  });

  it('returns aggregate counts without visitor identifiers', async () => {
    tables.news.findUnique.mockResolvedValue({ id, ...draft, publishedAt });
    tables.newsView.groupBy.mockResolvedValue([
      { newsId: id, authenticated: true, _count: { _all: 3 } },
      { newsId: id, authenticated: false, _count: { _all: 2 } },
    ]);
    expect((await service.details(id)).views).toEqual({
      total: 5,
      accounts: 3,
      guests: 2,
    });
  });
});
