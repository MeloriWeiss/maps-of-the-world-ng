import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import type { PublishedConsent } from '@wm/shared/legal';
import type { UserResponseDto } from '@wm/shared/users';
import { UserRole, UserStatus } from '@wm/shared/users';
import { CurrentAccountStore } from '@wm/web/data-access/profile';
import { ConsentDocumentsApiService } from '@wm/web/data-access/legal';
import { DocumentDetailsComponent } from './document-details.component';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

/** Проверяет реальный шаблон редактора в пустой БД и запрет редактирования для ADMIN. */
describe('раздел редакций согласия', () => {
  const user = signal<UserResponseDto | null>(null);
  const published: PublishedConsent = {
    id: 1,
    version: 'v1',
    title: 'Согласие',
    body: 'Текст',
    bodyHash: 'hash',
    createdAt: '2026-11-25T00:00:00Z',
  };
  const api = {
    current: jest.fn(() => of<PublishedConsent | null>(null)),
    versions: jest.fn(() => of<PublishedConsent[]>([])),
    publish: jest.fn(() => of(published)),
    restore: jest.fn(() => of({ ...published, id: 2, version: 'previous' })),
  };
  const originalResizeObserver = globalThis.ResizeObserver;
  beforeAll(() => {
    globalThis.ResizeObserver = class implements ResizeObserver {
      observe() {
        // В тестовой среде изменения размеров элементов не отслеживаются.
      }
      unobserve() {
        // Заглушка не создаёт наблюдений, которые нужно отменять.
      }
      disconnect() {
        // Заглушка не выделяет ресурсы, которые нужно освобождать.
      }
    };
  });
  afterAll(() => {
    globalThis.ResizeObserver = originalResizeObserver;
  });
  beforeEach(() => {
    user.set({
      id: 1,
      email: 'test@example.com',
      username: 'admin',
      role: UserRole.superAdmin,
      status: UserStatus.active,
    });
    jest.clearAllMocks();
    TestBed.configureTestingModule({
      imports: [DocumentDetailsComponent],
      providers: [
        provideRouter([
          { path: 'new', component: DocumentDetailsComponent },
          { path: ':id', component: DocumentDetailsComponent },
        ]),
        { provide: CurrentAccountStore, useValue: { user } },
        { provide: ConsentDocumentsApiService, useValue: api },
      ],
    });
  });
  afterEach(() => TestBed.resetTestingModule());

  it('показывает редактор первой публикации без документов в БД', async () => {
    const fixture = await RouterTestingHarness.create();
    const component = await fixture.navigateByUrl(
      '/new',
      DocumentDetailsComponent,
    );
    const element = fixture.routeNativeElement;
    expect(element?.querySelector('fieldset')?.disabled).toBe(false);
    const store = component.store;
    store.patch({ version: 'v1', body: 'Текст' });
    store.publish();
    expect(api.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        baseVersionId: 0,
        version: 'v1',
        body: 'Текст',
      }),
      'personal-data-processing',
    );
  });
  it('оставляет раздел доступным админу, но блокирует редактор и публикацию', async () => {
    user.update((current) =>
      current ? { ...current, role: UserRole.admin } : current,
    );
    const fixture = await RouterTestingHarness.create();
    const component = await fixture.navigateByUrl(
      '/new',
      DocumentDetailsComponent,
    );
    const element = fixture.routeNativeElement;
    expect(element?.querySelector('h1')).not.toBeNull();
    expect(element?.querySelector('fieldset')).toBeNull();
    component.store.publish();
    expect(api.publish).not.toHaveBeenCalled();
  });
  it('переключает тип документа и создаёт отдельный черновик соглашения', async () => {
    const fixture = await RouterTestingHarness.create();
    const component = await fixture.navigateByUrl(
      '/new',
      DocumentDetailsComponent,
    );
    await fixture.navigateByUrl(
      '/new?type=terms-of-use',
      DocumentDetailsComponent,
    );
    const store = component.store;
    expect(api.current).toHaveBeenLastCalledWith('terms-of-use');
    expect(store.draft().title).toBe('Пользовательское соглашение');
    expect(store.draft().version).not.toBe('');
  });

  it('возвращает выбранную редакцию, сохраняя историю на экране', async () => {
    const previous = { ...published, id: 2, version: 'previous' };
    api.current.mockReturnValueOnce(of(published));
    api.versions.mockReturnValueOnce(of([published, previous]));
    const fixture = await RouterTestingHarness.create();
    const component = await fixture.navigateByUrl(
      '/new',
      DocumentDetailsComponent,
    );
    const store = component.store;
    store.selected.set(previous);
    store.restore();
    expect(api.restore).toHaveBeenCalledWith(
      { baseVersionId: published.id, documentVersionId: previous.id },
      'personal-data-processing',
    );
    expect(store.current()?.id).toBe(previous.id);
    expect(store.history()).toHaveLength(2);
  });
});
