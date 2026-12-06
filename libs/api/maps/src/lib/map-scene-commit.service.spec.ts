import { Test } from '@nestjs/testing';
import { Logger } from '@nestjs/common';
import { PrismaMainService } from '@wm/api/database-main';
import { createEmptyMapSceneHeader } from '@wm/shared/workshop';
import { MapSceneCommitService } from './map-scene-commit.service';

describe('Полная замена сцены', () => {
  const mapId = 91;
  const accountId = 7;
  const header = createEmptyMapSceneHeader();
  const dto = {
    header: JSON.stringify(header),
    replaceScene: true,
    containers: [
      {
        id: header.rootId,
        kind: 'layer' as const,
        name: 'Карта',
        visible: true,
        locked: false,
        orderKey: 0,
        childIndex: 0,
      },
    ],
  };

  async function setup() {
    const commit = {
      id: 'commit',
      mapId,
      accountId,
      status: 'uploading',
      expectedRevision: 3,
      sourceMapId: null,
      expiresAt: new Date(Date.now() + 60_000),
      pages: [],
      tiles: [],
    };
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: commit.id }]),
      mapSceneCommit: {
        findUniqueOrThrow: jest.fn().mockResolvedValue(commit),
        findFirst: jest.fn().mockResolvedValue(commit),
        update: jest.fn().mockResolvedValue({}),
      },
      map: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest.fn(),
      },
      mapSceneTile: {
        findMany: jest.fn().mockResolvedValue([]),
        deleteMany: jest.fn(),
      },
      mapSceneTextureRef: { deleteMany: jest.fn() },
      mapSceneObjectPart: { deleteMany: jest.fn() },
      mapSceneObject: {
        deleteMany: jest.fn(),
        aggregate: jest.fn().mockResolvedValue({
          _count: { _all: 0 },
          _min: { minX: null, minY: null },
          _max: { maxX: null, maxY: null },
        }),
      },
      mapScenePage: { deleteMany: jest.fn() },
      mapSceneContainer: {
        deleteMany: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        upsert: jest.fn(),
        findUnique: jest
          .fn()
          .mockResolvedValue({ id: header.rootId, parentId: null }),
      },
      mapSceneCommitPage: { deleteMany: jest.fn() },
      mapSceneCommitTile: { deleteMany: jest.fn() },
    };
    const prisma = {
      $transaction: jest.fn(
        async (run: (transaction: typeof tx) => Promise<unknown>) => run(tx),
      ),
    };
    const module = await Test.createTestingModule({
      providers: [
        MapSceneCommitService,
        { provide: PrismaMainService, useValue: prisma },
      ],
    }).compile();
    return { service: module.get(MapSceneCommitService), tx, prisma, module };
  }

  beforeEach(() =>
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined),
  );
  afterEach(() => jest.restoreAllMocks());

  it('удаляет старое содержимое только целевой карты внутри транзакции', async () => {
    const { service, tx, prisma, module } = await setup();
    await expect(
      service.publish(mapId, accountId, 'commit', dto),
    ).resolves.toEqual({ revision: 4 });
    for (const store of [
      tx.mapScenePage,
      tx.mapSceneObjectPart,
      tx.mapSceneObject,
      tx.mapSceneTile,
      tx.mapSceneContainer,
      tx.mapSceneTextureRef,
    ]) {
      expect(store.deleteMany).toHaveBeenCalledWith({ where: { mapId } });
    }
    expect(tx.map.updateMany).toHaveBeenCalledWith({
      where: { id: mapId, accountId, revision: 3 },
      data: { revision: { increment: 1 } },
    });
    expect(prisma.$transaction).toHaveBeenCalledWith(
      expect.any(Function),
      expect.objectContaining({ isolationLevel: 'RepeatableRead' }),
    );
    await module.close();
  });

  it('не удаляет данные без блокировки коммита владельца', async () => {
    const { service, tx, module } = await setup();
    tx.$queryRaw.mockResolvedValueOnce([]);
    await expect(
      service.publish(mapId, accountId, 'commit', dto),
    ).rejects.toThrow('Map save not found');
    expect(tx.mapScenePage.deleteMany).not.toHaveBeenCalled();
    expect(tx.map.updateMany).not.toHaveBeenCalled();
    await module.close();
  });

  it('не начинает удаление при устаревшей ревизии', async () => {
    const { service, tx, module } = await setup();
    tx.map.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(
      service.publish(mapId, accountId, 'commit', dto),
    ).rejects.toThrow('Map changed');
    expect(tx.mapScenePage.deleteMany).not.toHaveBeenCalled();
    await module.close();
  });

  it('не подтверждает публикацию, если замена внутри транзакции не удалась', async () => {
    const { service, tx, module } = await setup();
    tx.mapSceneContainer.findUnique.mockResolvedValueOnce(null);
    await expect(
      service.publish(mapId, accountId, 'commit', dto),
    ).rejects.toThrow('Missing map root');
    expect(tx.mapSceneCommit.update).not.toHaveBeenCalled();
    await module.close();
  });
});
