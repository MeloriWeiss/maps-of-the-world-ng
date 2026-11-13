import type { BaseRoutes } from '@wm/web/shared';
import { NotFoundPageComponent } from '@wm/web/shared';

/** Маршруты страниц, отображаемых при отсутствии подходящего пути. */
export const notFoundRoutes: BaseRoutes = [
  {
    path: '**',
    component: NotFoundPageComponent,
    data: {
      seo: {
        title: 'Страница не найдена',
        description: 'Запрошенная страница не найдена.',
        index: false,
      },
    },
  },
];
