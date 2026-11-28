import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from './auth.service';
import { PrismaMainService } from '@wm/api/database-main';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { RegistrationConsentsService } from './registration-consents.service';

describe('AuthService', () => {
  let service: AuthService;

  const prismaMock = {
    $transaction: jest.fn(),
    user: {
      findUnique: jest.fn(),
      create: jest.fn(),
    },
    userSession: {
      deleteMany: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
  };

  const consentsMock = {
    assertAccepted: jest.fn(),
    record: jest.fn(),
  };

  const jwtMock = {
    signAsync: jest.fn(),
  };

  const configMock = {
    get: jest.fn(),
  };

  beforeEach(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaMainService, useValue: prismaMock },
        { provide: JwtService, useValue: jwtMock },
        { provide: ConfigService, useValue: configMock },
        {
          provide: RegistrationConsentsService,
          useValue: consentsMock,
        },
      ],
    }).compile();

    service = moduleRef.get<AuthService>(AuthService);

    jest.resetAllMocks();

    prismaMock.$transaction.mockImplementation(
      (operation: (tx: typeof prismaMock) => Promise<unknown>) =>
        operation(prismaMock),
    );
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  const registration = {
    email: 'consent@example.com',
    username: 'consent-user',
    password: 'Password1',
    personalDataConsent: true,
    personalDataConsentVersion: 'test-version-1',
    termsVersion: 'terms-1',
  };

  it('создаёт аккаунт и согласие внутри одной транзакции до выдачи сессии', async () => {
    const user = { id: 7, personalAccount: { id: 8 }, passwordHash: 'hash' };
    prismaMock.user.findUnique.mockResolvedValue(null);
    prismaMock.user.create.mockResolvedValue(user);
    const issueSession = jest
      .spyOn(service, 'createSessionAndIssueTokens')
      .mockResolvedValue({
        accessToken: 'access',
        refreshToken: 'refresh',
      });

    await service.register(registration);

    expect(consentsMock.assertAccepted).toHaveBeenCalledWith(
      true,
      'test-version-1',
    );
    expect(prismaMock.$transaction).toHaveBeenCalledWith(expect.any(Function));
    expect(consentsMock.record).toHaveBeenCalledWith(
      prismaMock,
      user.id,
      registration.personalDataConsentVersion,
      registration.termsVersion,
    );
    expect(consentsMock.record.mock.invocationCallOrder[0]).toBeGreaterThan(
      prismaMock.user.create.mock.invocationCallOrder[0],
    );
    expect(issueSession.mock.invocationCallOrder[0]).toBeGreaterThan(
      consentsMock.record.mock.invocationCallOrder[0],
    );
  });

  it('пробрасывает ошибку записи согласия из транзакции и не выдаёт сессию', async () => {
    const failure = new Error('Consent write failed');
    prismaMock.user.findUnique.mockResolvedValue(null);
    prismaMock.user.create.mockResolvedValue({ id: 7 });
    consentsMock.record.mockRejectedValue(failure);
    const issueSession = jest.spyOn(service, 'createSessionAndIssueTokens');

    await expect(service.register(registration)).rejects.toBe(failure);
    expect(issueSession).not.toHaveBeenCalled();
  });
});
