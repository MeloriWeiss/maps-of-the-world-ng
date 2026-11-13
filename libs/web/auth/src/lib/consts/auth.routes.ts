import { AUTH_TRANSLATIONS } from '../i18n/auth-translations';
import { provideTranslations } from '@wm/web/shared';
import type { BaseRoutes } from '@wm/web/shared';
import { LoginPageComponent } from '../feature-login/login-page/login-page.component';
import { RegisterPageComponent } from '../feature-register/register-page/register-page.component';

/** Маршруты входа, регистрации и восстановления доступа. */
export const authPageRoutes: BaseRoutes = [
  {
    providers: [provideTranslations(AUTH_TRANSLATIONS)],
    path: 'login',
    component: LoginPageComponent,
    data: {
      seo: {
        title: 'Вход',
        description: 'Вход в аккаунт GameMaster Helper.',
        index: false,
      },
    },
  },
  {
    providers: [provideTranslations(AUTH_TRANSLATIONS)],
    path: 'register',
    component: RegisterPageComponent,
    data: {
      seo: {
        title: 'Регистрация',
        description: 'Создание аккаунта GameMaster Helper.',
        index: false,
      },
    },
  },
];
