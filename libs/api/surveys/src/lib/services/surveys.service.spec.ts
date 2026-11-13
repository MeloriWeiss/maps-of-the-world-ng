import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma, PrismaMainService } from '@wm/api/database-main';
import { SurveysService } from './surveys.service';

describe('SurveysService access and response invariants', () => {
  const findUnique = jest.fn(),
    findMany = jest.fn(),
    findFirst = jest.fn(),
    create = jest.fn(),
    update = jest.fn();
  const transaction = {
    survey: { findUnique, update },
    surveyResponse: { findFirst, create },
  };
  const transact = jest.fn(
    (operation: (tx: typeof transaction) => Promise<unknown>) =>
      operation(transaction),
  );
  let service: SurveysService;
  const id = '8c2638a6-a348-47c9-9d4d-53a35418a8b2';
  const survey = {
    id,
    active: true,
    authenticatedOnly: false,
    publishedAt: new Date(),
    thankYou: 'Спасибо',
    questions: [
      {
        id: '6fa8fb8e-92f2-4548-8a8e-e01dd577f535',
        title: 'Комментарий',
        type: 'text',
        required: false,
        options: [],
      },
    ],
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    findUnique.mockResolvedValue(survey);
    findFirst.mockResolvedValue(null);
    create.mockResolvedValue({ id: 'answer' });
    const module = await Test.createTestingModule({
      providers: [
        SurveysService,
        {
          provide: PrismaMainService,
          useValue: { $transaction: transact, survey: { findMany } },
        },
      ],
    }).compile();
    service = module.get(SurveysService);
  });

  it('filters public availability by browser and account and excludes authenticated-only forms for guests', async () => {
    findMany.mockResolvedValue([]);
    await service.available({ browserKey: 'hash' });
    expect(findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          authenticatedOnly: false,
          active: true,
          responses: { none: { OR: [{ browserKey: 'hash' }] } },
        }),
      }),
    );
    await service.available({ browserKey: 'hash', userId: 8 });
    expect(findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          responses: { none: { OR: [{ browserKey: 'hash' }, { userId: 8 }] } },
        }),
      }),
    );
  });
  it('accepts a guest response atomically without exposing other responses', async () => {
    await expect(
      service.submit(id, { answers: [] }, { browserKey: 'hash' }),
    ).resolves.toEqual({ thankYou: 'Спасибо' });
    expect(transact).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: 'Serializable',
    });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ surveyId: id, browserKey: 'hash' }),
      }),
    );
  });
  it('rejects inactive and authenticated-only surveys for guests before writing', async () => {
    findUnique.mockResolvedValue({ ...survey, active: false });
    await expect(
      service.submit(id, { answers: [] }, { browserKey: 'hash' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    findUnique.mockResolvedValue({ ...survey, authenticatedOnly: true });
    await expect(
      service.submit(id, { answers: [] }, { browserKey: 'hash' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(create).not.toHaveBeenCalled();
  });
  it('accepts authenticated-only surveys for an authenticated account', async () => {
    findUnique.mockResolvedValue({ ...survey, authenticatedOnly: true });
    await expect(
      service.submit(id, { answers: [] }, { browserKey: 'hash', userId: 8 }),
    ).resolves.toEqual({ thankYou: 'Спасибо' });
  });
  it('rejects repeated submission by either identity', async () => {
    findFirst.mockResolvedValue({ id: 'existing' });
    await expect(
      service.submit(id, { answers: [] }, { browserKey: 'hash', userId: 8 }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(create).not.toHaveBeenCalled();
  });
  it('handles a database uniqueness race as a conflict', async () => {
    create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('duplicate', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );
    await expect(
      service.submit(id, { answers: [] }, { browserKey: 'hash' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });
  it('retries serializable conflicts', async () => {
    create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('retry', {
        code: 'P2034',
        clientVersion: 'test',
      }),
    );
    await expect(
      service.submit(id, { answers: [] }, { browserKey: 'hash' }),
    ).resolves.toEqual({ thankYou: 'Спасибо' });
    expect(transact).toHaveBeenCalledTimes(2);
  });
  it('keeps first publication immutable even after disabling', async () => {
    findUnique.mockResolvedValue({ ...survey, active: false });
    await expect(
      service.update(id, {
        title: 'Changed',
        description: '',
        thankYou: '',
        authenticatedOnly: false,
        questions: survey.questions.map((q) => ({ ...q, type: 'text' })),
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(update).not.toHaveBeenCalled();
  });
});
