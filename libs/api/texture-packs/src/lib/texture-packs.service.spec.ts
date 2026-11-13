import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaMainService } from '@wm/api/database-main';
import { TexturePacksService } from './texture-packs.service';
import { TexturesService } from './textures.service';

describe('TexturePacksService', () => {
  const prisma = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    texturePack: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      update: jest.fn(),
    },
    texture: {
      findMany: jest.fn(),
      count: jest.fn(),
      updateMany: jest.fn(),
    },
    $transaction: jest.fn(),
  };
  const textures = {
    upload: jest.fn(),
    validateFile: jest.fn(),
    remove: jest.fn(),
    removeFiles: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('normalizes values when creating a pack', async () => {
    prisma.texturePack.create.mockResolvedValue({ id: 'pack-id' });
    const service = await createService();

    await service.create(7, {
      name: '  Stone  ',
      description: '  Walls  ',
    });

    expect(prisma.texturePack.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          accountId: 7,
          name: 'Stone',
          description: 'Walls',
        },
      }),
    );
  });

  it('rejects a whitespace-only pack name', async () => {
    const service = await createService();

    expect(() => service.create(7, { name: '   ' })).toThrow(
      BadRequestException,
    );
  });

  it('updates only a pack owned by the account and normalizes values', async () => {
    prisma.texturePack.findFirst.mockResolvedValue({ id: 'pack-id' });
    prisma.texturePack.update.mockResolvedValue({ id: 'pack-id' });
    const service = await createService();

    await service.update(7, 'pack-id', {
      name: '  Stone walls  ',
      description: '   ',
    });

    expect(prisma.texturePack.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'pack-id' },
        data: {
          name: 'Stone walls',
          description: null,
        },
      }),
    );
  });

  it('does not upload into a pack owned by another account', async () => {
    prisma.texturePack.findFirst.mockResolvedValue(null);
    const service = await createService();

    await expect(
      service.upload(7, 'foreign-pack', [
        {
          originalname: 'stone.png',
          mimetype: 'image/png',
          size: 8,
          buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        },
      ]),
    ).rejects.toThrow(NotFoundException);
    expect(textures.upload).not.toHaveBeenCalled();
  });

  it('returns only the requested page of an owned pack', async () => {
    prisma.texturePack.findFirst.mockResolvedValue({ id: 'pack-id' });
    prisma.$transaction.mockResolvedValue([[{ id: 'texture-id' }], 49]);
    const service = await createService();

    await expect(
      service.listOwnedTextures(7, 'pack-id', { page: 2, pageSize: 24 }),
    ).resolves.toEqual({
      items: [{ id: 'texture-id' }],
      total: 49,
      page: 2,
      pageSize: 24,
    });
    expect(prisma.texture.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 24, take: 24 }),
    );
  });

  it('never includes drafts in the public catalog', async () => {
    prisma.texturePack.findMany.mockResolvedValue([]);
    prisma.$transaction.mockResolvedValue([[], 0]);
    const service = await createService();

    await service.listPublicCatalog({ page: 1, pageSize: 9 });

    expect(prisma.texturePack.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          isPublished: true,
          isHidden: false,
          deletedAt: null,
        },
      }),
    );
  });

  it('returns published pack details with public author data', async () => {
    prisma.texturePack.findFirst.mockResolvedValue({
      id: 'pack-id',
      name: 'Stone',
      owner: { userId: 11, nickname: 'Cartographer' },
      _count: { textures: 4, likes: 1 },
    });
    const service = await createService();

    await expect(service.getPublicPack('pack-id', 7)).resolves.toEqual({
      id: 'pack-id',
      name: 'Stone',
      isLiked: true,
      _count: { textures: 4 },
      author: { id: 11, nickname: 'Cartographer' },
    });
    expect(prisma.texturePack.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 'pack-id',
          isPublished: true,
          isHidden: false,
          deletedAt: null,
        },
        select: expect.objectContaining({
          _count: {
            select: {
              textures: { where: { deletedAt: null } },
              likes: { where: { accountId: 7 } },
            },
          },
        }),
      }),
    );
  });

  it('does not expose textures of an unpublished pack', async () => {
    prisma.texturePack.findFirst.mockResolvedValue(null);
    const service = await createService();

    await expect(
      service.listPublicTextures('draft-pack', { page: 1, pageSize: 24 }),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('does not publish an empty texture pack', async () => {
    prisma.$transaction.mockImplementationOnce(
      (operation: (tx: typeof prisma) => Promise<unknown>) => operation(prisma),
    );
    prisma.texturePack.findFirst.mockResolvedValue({
      id: 'pack-id',
      _count: { textures: 0 },
    });
    const service = await createService();

    await expect(service.updatePublication(7, 'pack-id', true)).rejects.toThrow(
      BadRequestException,
    );
    expect(prisma.texturePack.update).not.toHaveBeenCalled();
  });

  it('delegates texture removal with owner and pack identifiers', async () => {
    textures.remove.mockResolvedValue({ id: 'texture-id' });
    prisma.texture.count.mockResolvedValue(1);
    const service = await createService();

    await service.removeOwnedTexture(7, 'pack-id', 'texture-id');

    expect(textures.remove).toHaveBeenCalledWith(7, 'pack-id', 'texture-id');
  });

  it('soft-deletes only an owned pack and its textures', async () => {
    prisma.texturePack.findFirst.mockResolvedValue({ id: 'pack-id' });
    const service = await createService();

    await expect(service.removeOwned(7, 'pack-id')).resolves.toEqual({
      id: 'pack-id',
    });
    expect(prisma.texturePack.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'pack-id' },
        data: expect.objectContaining({
          deletedAt: expect.any(Date),
          isPublished: false,
          publishedAt: null,
        }),
      }),
    );
    expect(prisma.texture.updateMany).toHaveBeenCalledWith({
      where: { packId: 'pack-id', accountId: 7, deletedAt: null },
      data: { deletedAt: expect.any(Date) },
    });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('does not delete a pack owned by another account', async () => {
    prisma.texturePack.findFirst.mockResolvedValue(null);
    const service = await createService();

    await expect(service.removeOwned(7, 'foreign-pack')).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  async function createService() {
    const moduleRef = await Test.createTestingModule({
      providers: [
        TexturePacksService,
        { provide: PrismaMainService, useValue: prisma },
        { provide: TexturesService, useValue: textures },
      ],
    }).compile();
    return moduleRef.get(TexturePacksService);
  }
});
