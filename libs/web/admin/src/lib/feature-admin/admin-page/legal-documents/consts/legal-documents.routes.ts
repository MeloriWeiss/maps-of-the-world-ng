import { confirmUnsavedChanges } from '@wm/web/shared';
import type { BaseRoutes } from '@wm/web/shared';

/** Список, создание и просмотр юридических редакций; все страницы служебные. */
export const legalDocumentsRoutes: BaseRoutes = [
  {
    path: '',
    data: {
      seo: {
        title: 'Документы — управление сайтом',
        description: 'Управление редакциями юридических документов.',
        index: false,
      },
    },
    children: [
      {
        path: '',
        pathMatch: 'full',
        loadComponent: () =>
          import('../legal-documents.component').then(
            (m) => m.LegalDocumentsComponent,
          ),
      },
      {
        path: 'new',
        data: {
          seo: {
            title: 'Новая редакция — Документы',
            description: 'Создание новой редакции юридического документа.',
            index: false,
          },
        },
        canDeactivate: [confirmUnsavedChanges],
        loadComponent: () =>
          import('../document-details/document-details.component').then(
            (m) => m.DocumentDetailsComponent,
          ),
      },
      {
        path: ':id',
        data: {
          seo: {
            title: 'Просмотр редакции — Документы',
            description:
              'Просмотр опубликованной редакции юридического документа.',
            index: false,
          },
        },
        canDeactivate: [confirmUnsavedChanges],
        loadComponent: () =>
          import('../document-details/document-details.component').then(
            (m) => m.DocumentDetailsComponent,
          ),
      },
    ],
  },
];
