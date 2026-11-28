import type { BaseRoutes } from '@wm/web/shared';
import { PrivacyPageComponent } from '../privacy-page/privacy-page.component';

/** Рабочая политика исключена из индексации до подтверждения реквизитов и условий. */
export const privacyRoutes: BaseRoutes = [
  {
    path: '',
    component: PrivacyPageComponent,
    data: {
      seo: {
        title: 'Политика конфиденциальности — черновик',
        description:
          'Политика GameMaster Helper: оператор, данные, цели и основания обработки, хранение, резервные копии и обращения пользователей.',
        index: false,
        canonicalPath: '/privacy',
      },
    },
  },
];
