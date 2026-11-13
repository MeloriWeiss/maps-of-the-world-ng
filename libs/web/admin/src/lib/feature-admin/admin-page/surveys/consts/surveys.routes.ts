import { confirmUnsavedChanges, provideTranslations } from '@wm/web/shared';
import type { BaseRoutes } from '@wm/web/shared';
import { SURVEYS_TRANSLATIONS } from '@wm/web/surveys';

/** Административные формы и ответы закрыты от индексации. */
export const surveysRoutes: BaseRoutes = [
  {
    path: '',
    providers: [provideTranslations(SURVEYS_TRANSLATIONS)],
    data: {
      seo: {
        title: 'Опросники — управление',
        description: 'Управление опросниками и обратной связью.',
        index: false,
      },
    },
    children: [
      {
        path: '',
        loadComponent: () =>
          import('../surveys.component').then((m) => m.SurveysComponent),
      },
      {
        path: 'new',
        canDeactivate: [confirmUnsavedChanges],
        loadComponent: () =>
          import('../survey-details/survey-details.component').then(
            (m) => m.SurveyDetailsComponent,
          ),
      },
      {
        path: ':id',
        canDeactivate: [confirmUnsavedChanges],
        loadComponent: () =>
          import('../survey-details/survey-details.component').then(
            (m) => m.SurveyDetailsComponent,
          ),
      },
    ],
  },
];
