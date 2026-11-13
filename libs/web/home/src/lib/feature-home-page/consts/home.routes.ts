import type { BaseRoutes } from '@wm/web/shared';
import { provideTranslations } from '@wm/web/shared';
import { HomePageComponent } from '../home-page/home-page.component';
import { HOME_TRANSLATIONS } from '../../i18n/home-translations';

/** Маршруты главной страницы и её дочерних разделов. */
export const homeRoutes: BaseRoutes = [
  {
    path: '',
    component: HomePageComponent,
    providers: [provideTranslations(HOME_TRANSLATIONS)],
    data: {
      seo: {
        title: 'Онлайн-редактор карт для НРИ',
        description:
          'Создавайте атмосферные карты для настольных ролевых игр в браузере, используйте текстур-паки и делитесь мирами.',
        index: true,
        canonicalPath: '/home',
      },
    },
  },
];
