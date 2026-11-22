import { provideTranslations } from '@wm/web/shared';
import type { BaseRoutes } from '@wm/web/shared';
import { NEWS_TRANSLATIONS } from '../i18n/news-translations';

/** Публичные страницы новостей; динамические метаданные уточняет фасад страницы. */
export const newsRoutes: BaseRoutes = [
  {
    path: '',
    providers: [provideTranslations(NEWS_TRANSLATIONS)],
    children: [
      {
        path: '',
        pathMatch: 'full',
        loadComponent: () =>
          import('../feature-news-list/news-list/news-list.component').then(
            (m) => m.NewsListComponent,
          ),
        data: {
          seo: {
            title: 'Новости проекта',
            description: 'Обновления и объявления GameMaster Helper.',
            canonicalPath: '/news',
            index: true,
          },
        },
      },
      {
        path: ':slug',
        loadComponent: () =>
          import(
            '../feature-news-article/news-article/news-article.component'
          ).then((m) => m.NewsArticleComponent),
        data: {
          seo: {
            title: 'Новость проекта',
            description: 'Обновления GameMaster Helper.',
            index: false,
            type: 'article',
          },
        },
      },
    ],
  },
];
