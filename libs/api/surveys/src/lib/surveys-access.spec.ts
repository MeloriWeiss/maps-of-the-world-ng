import {
  ExecutionContext,
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { JwtAccessGuard, OptionalJwtAccessGuard } from '@wm/api/auth';
import type { AccessRequest } from '@wm/api/auth';
import { UserRole } from '@wm/shared/users';
import { AdminSurveysController } from './admin-surveys.controller';
import { SurveysController } from './surveys.controller';
import { SurveysService } from './services/surveys.service';
import { SurveyResultsService } from './services/survey-results.service';
import { SurveyIdentityService } from './services/survey-identity.service';

/** HTTP-проверки границы модуля. Вход подменён; production RolesGuard остаётся настоящим. */
describe('Survey HTTP access boundary', () => {
  let app: INestApplication;
  let base: string;
  const available = jest.fn().mockResolvedValue([]);
  const submit = jest.fn().mockResolvedValue({ thankYou: 'Спасибо' });
  const responses = jest.fn().mockResolvedValue({ items: [], total: 0 });
  const id = '3b620d11-05a8-43bf-9eb3-9e7ac46fc632';

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [SurveysController, AdminSurveysController],
      providers: [
        SurveyIdentityService,
        { provide: SurveysService, useValue: { available, submit } },
        { provide: SurveyResultsService, useValue: { responses } },
      ],
    })
      .overrideGuard(OptionalJwtAccessGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(JwtAccessGuard)
      .useValue({
        canActivate: (context: ExecutionContext) => {
          const request = context.switchToHttp().getRequest<AccessRequest>();
          const role = request.headers['x-test-role'];
          if (role !== UserRole.user && role !== UserRole.admin)
            throw new UnauthorizedException();
          request.user = { userId: 8, profileId: 8, role };
          return true;
        },
      })
      .compile();
    app = module.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.listen(0, '127.0.0.1');
    base = await app.getUrl();
  });
  afterAll(async () => {
    await app?.close();
  });
  beforeEach(() => jest.clearAllMocks());

  it('lets a guest discover active surveys and receive a browser cookie', async () => {
    const response = await fetch(`${base}/api/surveys`);
    expect(response.status).toBe(200);
    expect(response.headers.get('set-cookie')).toContain('HttpOnly');
    expect(response.headers.get('cache-control')).toContain('no-store');
  });
  it('blocks guests and ordinary users from all respondent data', async () => {
    expect(
      (await fetch(`${base}/api/admin/surveys/${id}/responses`)).status,
    ).toBe(401);
    expect(
      (
        await fetch(`${base}/api/admin/surveys/${id}/responses`, {
          headers: { 'x-test-role': UserRole.user },
        })
      ).status,
    ).toBe(403);
    expect(responses).not.toHaveBeenCalled();
    expect(
      (
        await fetch(`${base}/api/admin/surveys/${id}/responses`, {
          headers: { 'x-test-role': UserRole.admin },
        })
      ).status,
    ).toBe(200);
  });
  it('does not expose responses through a public read endpoint', async () => {
    expect((await fetch(`${base}/api/surveys/${id}/responses`)).status).toBe(
      404,
    );
  });
  it('requires a valid browser cookie and rejects malformed nested answers', async () => {
    const request = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answers: [] }),
    };
    expect(
      (await fetch(`${base}/api/surveys/${id}/responses`, request)).status,
    ).toBe(401);
    const discovery = await fetch(`${base}/api/surveys`);
    const cookie = discovery.headers.get('set-cookie')?.split(';')[0] ?? '';
    expect(
      (
        await fetch(`${base}/api/surveys/${id}/responses`, {
          ...request,
          headers: { ...request.headers, Cookie: cookie },
          body: JSON.stringify({
            answers: [{ questionId: 'invalid', values: [123] }],
          }),
        })
      ).status,
    ).toBe(400);
    expect(submit).not.toHaveBeenCalled();
    expect(
      (
        await fetch(`${base}/api/surveys/${id}/responses`, {
          ...request,
          headers: { ...request.headers, Cookie: cookie },
        })
      ).status,
    ).toBe(201);
  });
});
