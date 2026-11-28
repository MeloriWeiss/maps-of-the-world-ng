import type { BaseRoutes } from '@wm/web/shared';
import { TermsPageComponent } from '../terms-page/terms-page.component';
import { PersonalDataConsentPageComponent } from '../personal-data-consent-page/personal-data-consent-page.component';
import { CookiePageComponent } from '../cookie-page/cookie-page.component';

/** Документы доступны по постоянным адресам, но исключены из индексации до заполнения. */
export const legalRoutes: BaseRoutes = [
  {
    path: 'terms',
    component: TermsPageComponent,
    data: {
      seo: {
        title: 'Пользовательское соглашение — GameMaster Helper',
        description:
          'Условия использования редактора карт, каталогов и форума, права на материалы и модерация.',
        index: false,
        canonicalPath: '/terms',
      },
    },
  },
  {
    path: 'personal-data-consent',
    component: PersonalDataConsentPageComponent,
    data: {
      seo: {
        title: 'Согласие на обработку персональных данных — GameMaster Helper',
        description:
          'Отдельное согласие: оператор, цели, перечень данных, способы обработки и отзыв.',
        index: false,
        canonicalPath: '/personal-data-consent',
      },
    },
  },
  {
    path: 'cookies',
    component: CookiePageComponent,
    data: {
      seo: {
        title: 'Cookies и локальные хранилища — GameMaster Helper',
        description:
          'Назначение и сроки cookies авторизации, статистики и опросов, локальные настройки и черновики.',
        index: false,
        canonicalPath: '/cookies',
      },
    },
  },
];
