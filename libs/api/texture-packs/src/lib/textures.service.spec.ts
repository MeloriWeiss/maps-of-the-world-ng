import { Test } from '@nestjs/testing';
import { PrismaMainService } from '@wm/api/database-main';
import { FakeObjectStorage } from '../testing/fake-object-storage';
import { OBJECT_STORAGE } from '@wm/api/shared';
import { TexturesService } from './textures.service';
import { TextureFilesService } from './texture-files.service';

describe('TexturesService', () => {
  it('queues failed uploads instead of blindly deleting shared image bytes', async () => {
    const storage = new FakeObjectStorage();
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      texturePack: {
        findFirst: jest.fn().mockResolvedValue({ isPublished: false }),
      },
      texture: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockRejectedValue(new Error('Database unavailable')),
      },
    };
    const prisma = {
      $transaction: jest
        .fn()
        .mockImplementation(
          (operation: (client: typeof tx) => Promise<unknown>) => operation(tx),
        ),
    };
    const files = {
      ensureHashes: jest.fn().mockResolvedValue(undefined),
      forUpload: jest.fn().mockImplementation(async () => {
        await storage.put({
          key: 'shared.png',
          body: png,
          contentType: 'image/png',
        });
        return {
          id: 'file-id',
          objectKey: 'shared.png',
          publicationOwnerId: 1,
        };
      }),
      queueFailedUpload: jest.fn().mockResolvedValue(undefined),
    };
    const moduleRef = await Test.createTestingModule({
      providers: [
        TexturesService,
        { provide: TextureFilesService, useValue: files },
        { provide: PrismaMainService, useValue: prisma },
        { provide: OBJECT_STORAGE, useValue: storage },
      ],
    }).compile();
    const service = moduleRef.get(TexturesService);
    const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

    await expect(
      service.upload(
        1,
        'texture',
        {
          originalname: 'texture.png',
          mimetype: 'image/png',
          size: png.length,
          buffer: png,
        },
        'pack-id',
      ),
    ).rejects.toThrow('Database unavailable');

    expect(storage.objects.size).toBe(1);
    expect(files.queueFailedUpload).toHaveBeenCalledWith(
      expect.objectContaining({ buffer: png }),
    );
  });

  it('soft deletes only an owned texture from its pack', async () => {
    const prisma = {
      texture: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'texture-id',
        }),
        update: jest.fn().mockResolvedValue({ id: 'texture-id' }),
      },
    };
    const moduleRef = await Test.createTestingModule({
      providers: [
        TexturesService,
        { provide: TextureFilesService, useValue: {} },
        { provide: PrismaMainService, useValue: prisma },
        { provide: OBJECT_STORAGE, useValue: new FakeObjectStorage() },
      ],
    }).compile();
    const service = moduleRef.get(TexturesService);

    await expect(service.remove(7, 'pack-id', 'texture-id')).resolves.toEqual({
      id: 'texture-id',
    });
    expect(prisma.texture.findFirst).toHaveBeenCalledWith({
      where: {
        id: 'texture-id',
        packId: 'pack-id',
        accountId: 7,
        deletedAt: null,
        pack: { deletedAt: null },
      },
      select: { id: true },
    });
    expect(prisma.texture.update).toHaveBeenCalledWith({
      where: { id: 'texture-id' },
      data: { deletedAt: expect.any(Date) },
    });
  });
});
