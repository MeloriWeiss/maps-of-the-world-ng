import type { BaseRoutes } from '@wm/web/shared';
import { PrivacyPageComponent } from '../privacy-page/privacy-page.component';

/** Публично доступный черновик политики исключён из индексации до подготовки текста. */
export const privacyRoutes: BaseRoutes = [
  {
    path: '',
    component: PrivacyPageComponent,
    data: {
      seo: {
        title: 'Политика конфиденциальности — черновик',
        description:
          'Рабочая редакция политики GameMaster Helper: данные и цели обработки, сроки cookies и локальных хранилищ, обращения пользователей и сведения, требующие уточнения.',
        index: false,
        canonicalPath: '/privacy',
      },
    },
  },
];
