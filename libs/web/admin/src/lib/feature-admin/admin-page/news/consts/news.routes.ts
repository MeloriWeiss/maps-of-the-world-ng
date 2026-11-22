import { provideTranslations } from '@wm/web/shared';
import type { BaseRoutes } from '@wm/web/shared';
import { NEWS_TRANSLATIONS } from '@wm/web/news';
import {
  NewsEditorComponent,
  confirmNewsEditorExit,
} from '../news-editor/news-editor.component';

/** Служебный раздел публикаций и статистики; публичная лента находится в /news. */
export const adminNewsRoutes: BaseRoutes = [
  {
    path: '',
    providers: [provideTranslations(NEWS_TRANSLATIONS)],
    data: {
      seo: {
        title: 'Управление новостями',
        description: 'Редактор публикаций и статистика открытий.',
        index: false,
      },
    },
    children: [
      {
        path: '',
        pathMatch: 'full',
        loadComponent: () =>
          import('../news.component').then((m) => m.AdminNewsComponent),
      },
      {
        path: 'new',
        component: NewsEditorComponent,
        canDeactivate: [confirmNewsEditorExit],
      },
      {
        path: ':id',
        component: NewsEditorComponent,
        canDeactivate: [confirmNewsEditorExit],
      },
    ],
  },
];
