import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { LEGAL_DOCUMENT_KEYS } from '@wm/shared/legal';
import type { LegalDocumentKey, PublishedConsent } from '@wm/shared/legal';
import { ConsentDocumentsApiService } from '../../legal/services/consent-documents-api.service';
import { RegistrationDocumentsStore } from './registration-documents.store';

describe('документы регистрации', () => {
  const consent: PublishedConsent = {
    id: 1,
    title: 'Согласие',
    version: 'pd-1',
    body: 'Текст ПД',
    bodyHash: 'hash',
    createdAt: '2026-11-28',
  };
  const terms: PublishedConsent = {
    ...consent,
    id: 2,
    title: 'Соглашение',
    version: 'terms-1',
  };
  afterEach(() => TestBed.resetTestingModule());
  it('загружает два независимых опубликованных документа', () => {
    const api = {
      current: jest.fn((key: LegalDocumentKey) =>
        of(key === LEGAL_DOCUMENT_KEYS.termsOfUse ? terms : consent),
      ),
    };
    TestBed.configureTestingModule({
      providers: [
        RegistrationDocumentsStore,
        { provide: ConsentDocumentsApiService, useValue: api },
      ],
    });
    const store = TestBed.inject(RegistrationDocumentsStore);
    store.load();
    expect(store.data()?.version).toBe('pd-1');
    expect(store.terms()?.version).toBe('terms-1');
    expect(api.current).toHaveBeenCalledTimes(2);
  });
  it('объясняет отсутствие первой публикации соглашения', () => {
    const api = {
      current: jest.fn((key: LegalDocumentKey) =>
        of(key === LEGAL_DOCUMENT_KEYS.termsOfUse ? null : consent),
      ),
    };
    TestBed.configureTestingModule({
      providers: [
        RegistrationDocumentsStore,
        { provide: ConsentDocumentsApiService, useValue: api },
      ],
    });
    const store = TestBed.inject(RegistrationDocumentsStore);
    store.load();
    expect(store.terms()).toBeNull();
    expect(store.error()).not.toBe('');
    expect(store.loading()).toBe(false);
  });
});
