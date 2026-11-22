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
import { AdminNewsController } from './admin-news.controller';
import { NewsController } from './news.controller';
import { NewsService } from './services/news.service';
import { NewsIdentityService } from './services/news-identity.service';

/** HTTP-границы с настоящим RolesGuard и DTO, без БД и реальных сессий. */
describe('News HTTP access boundary', () => {
  let app: INestApplication;
  let base: string;
  const id = '3b620d11-05a8-43bf-9eb3-9e7ac46fc632';
  const draft = {
    title: 'Update',
    slug: 'project-update',
    summary: 'Summary',
    body: 'Text',
  };
  const service = {
    list: jest.fn().mockResolvedValue({ items: [], total: 0 }),
    article: jest.fn().mockResolvedValue({ ...draft, id }),
    recordView: jest.fn().mockResolvedValue({ read: true }),
    adminList: jest.fn().mockResolvedValue({ items: [] }),
    details: jest.fn().mockResolvedValue({ ...draft, id }),
    create: jest.fn().mockResolvedValue({ ...draft, id }),
    update: jest.fn().mockResolvedValue({ ...draft, id }),
    availability: jest.fn().mockResolvedValue({ ...draft, id }),
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [NewsController, AdminNewsController],
      providers: [
        NewsIdentityService,
        { provide: NewsService, useValue: service },
      ],
    })
      .overrideGuard(OptionalJwtAccessGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(JwtAccessGuard)
      .useValue({
        canActivate: (context: ExecutionContext) => {
          const request = context.switchToHttp().getRequest<AccessRequest>();
          const role = request.headers['x-test-role'];
          if (
            role !== UserRole.user &&
            role !== UserRole.admin &&
            role !== UserRole.superAdmin
          )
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

  it('serves public news with a private HttpOnly visitor cookie, without counting list views', async () => {
    const response = await fetch(`${base}/api/news`);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(response.headers.get('set-cookie')).toContain('HttpOnly');
    expect(response.headers.get('set-cookie')).toContain('Path=/api/news');
    expect(service.recordView).not.toHaveBeenCalled();
  });

  it('blocks guests and ordinary users from every management endpoint', async () => {
    const endpoints = [
      { path: '', method: 'GET' },
      { path: `/${id}`, method: 'GET' },
      { path: '', method: 'POST', body: draft },
      { path: `/${id}`, method: 'PATCH', body: draft },
      { path: `/${id}/availability`, method: 'PATCH', body: { active: true } },
    ];
    for (const endpoint of endpoints) {
      for (const role of [undefined, UserRole.user]) {
        const response = await fetch(`${base}/api/admin/news${endpoint.path}`, {
          method: endpoint.method,
          headers: {
            'Content-Type': 'application/json',
            ...(role ? { 'x-test-role': role } : {}),
          },
          body: endpoint.body ? JSON.stringify(endpoint.body) : undefined,
        });
        expect(response.status).toBe(role ? 403 : 401);
      }
    }
    expect(service.create).not.toHaveBeenCalled();
    expect(service.availability).not.toHaveBeenCalled();
  });

  it.each([UserRole.admin, UserRole.superAdmin])(
    'allows %s to create a validated draft',
    async (role) => {
      const response = await fetch(`${base}/api/admin/news`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-test-role': role },
        body: JSON.stringify(draft),
      });
      expect(response.status).toBe(201);
      expect(service.create).toHaveBeenCalledWith(
        expect.objectContaining(draft),
      );
    },
  );

  it('rejects empty text, invalid slugs and attempts to write publication state through a draft', async () => {
    for (const body of [
      { ...draft, title: '   ' },
      { ...draft, slug: '../admin' },
      { ...draft, active: true },
    ]) {
      const response = await fetch(`${base}/api/admin/news`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-test-role': UserRole.admin,
        },
        body: JSON.stringify(body),
      });
      expect(response.status).toBe(400);
    }
    expect(service.create).not.toHaveBeenCalled();
  });

  it('requires a guest cookie to register an opening, and never counts a GET as a view', async () => {
    const options = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    };
    expect((await fetch(`${base}/api/news/${id}/views`, options)).status).toBe(
      401,
    );
    const article = await fetch(`${base}/api/news/project-update`);
    expect(article.status).toBe(200);
    expect(service.recordView).not.toHaveBeenCalled();
    const cookie = article.headers.get('set-cookie')?.split(';')[0] ?? '';
    expect(
      (
        await fetch(`${base}/api/news/${id}/views`, {
          ...options,
          headers: { ...options.headers, cookie },
        })
      ).status,
    ).toBe(201);
    expect(service.recordView).toHaveBeenCalledWith(id, {
      viewerKey: expect.stringMatching(/^[a-f0-9]{64}$/),
      authenticated: false,
    });
  });
});
