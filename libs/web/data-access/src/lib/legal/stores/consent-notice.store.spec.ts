import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { of, Subject } from 'rxjs';
import type { UserResponseDto } from '@wm/shared/users';
import { UserRole, UserStatus } from '@wm/shared/users';
import type { PublishedConsent } from '@wm/shared/legal';
import { CurrentAccountStore } from '../../profile';
import { ConsentDocumentsApiService } from '../services/consent-documents-api.service';
import { ConsentNoticeStore } from './consent-notice.store';

describe('уведомление о согласии', () => {
  const document: PublishedConsent = {
    id: 11,
    version: 'v2',
    title: 'Согласие',
    body: 'Полный текст',
    bodyHash: 'hash',
    createdAt: '2026-11-25T00:00:00Z',
  };
  const initial: UserResponseDto = {
    id: 7,
    email: 'test@example.com',
    username: 'user',
    role: UserRole.user,
    status: UserStatus.active,
    pendingConsent: {
      id: document.id,
      version: document.version,
      title: document.title,
    },
  };
  const user = signal<UserResponseDto | null>(initial);
  const api = {
    version: jest.fn(() => of(document)),
    decide: jest.fn(() => of({ versionId: document.id })),
  };
  let store: ConsentNoticeStore;

  beforeEach(() => {
    user.set({ ...initial });
    jest.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        ConsentNoticeStore,
        { provide: ConsentDocumentsApiService, useValue: api },
        {
          provide: CurrentAccountStore,
          useValue: {
            user,
            authenticate: (value: UserResponseDto) => user.set(value),
          },
        },
      ],
    });
    store = TestBed.inject(ConsentNoticeStore);
    TestBed.flushEffects();
  });
  afterEach(() => TestBed.resetTestingModule());

  it('использует статус аккаунта и не делает запрос до открытия текста', () => {
    expect(store.available()).toBe(true);
    expect(api.version).not.toHaveBeenCalled();
    expect(api.decide).not.toHaveBeenCalled();
  });
  it('при отказе сохраняет решение и оставляет аккаунт активным', () => {
    store.open();
    store.decide(false);
    expect(api.decide).toHaveBeenCalledWith(
      document.id,
      false,
      'personal-data-processing',
    );
    expect(store.available()).toBe(false);
    expect(user()?.status).toBe(UserStatus.active);
    expect(user()?.id).toBe(initial.id);
  });
  it('закрытие откладывает показ без фиктивного согласия или отказа', () => {
    store.postpone();
    expect(store.available()).toBe(false);
    expect(user()?.pendingConsent?.id).toBe(document.id);
    expect(api.decide).not.toHaveBeenCalled();
  });
  it('игнорирует загрузку предыдущего аккаунта после выхода', () => {
    const response = new Subject<PublishedConsent>();
    api.version.mockReturnValueOnce(response);
    store.open();
    user.set(null);
    TestBed.flushEffects();
    response.next(document);
    response.complete();
    expect(store.document()).toBeNull();
    expect(store.available()).toBe(false);
  });
  it('после решения по ПД отдельно предлагает пользовательское соглашение', () => {
    user.set({
      ...initial,
      pendingDocuments: [
        {
          id: document.id,
          version: document.version,
          title: document.title,
          documentKey: 'personal-data-processing',
        },
        {
          id: 12,
          version: 'terms-1',
          title: 'Соглашение',
          documentKey: 'terms-of-use',
        },
      ],
    });
    TestBed.flushEffects();
    store.open();
    store.decide(false);
    expect(store.proposed()?.id).toBe(12);
    expect(store.actionLabel()).toBe('Принимаю соглашение');
  });
});
