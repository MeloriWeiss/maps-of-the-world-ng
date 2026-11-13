import { MODS_TRANSLATIONS } from '../i18n/mods-translations';
import { provideTranslations } from '@wm/web/shared';
import type { BaseRoutes } from '@wm/web/shared';
import { ModsListComponent } from '../feature-mods-list/mods-list/mods-list.component';
import { ModsPageComponent } from '../feature-mods-page/mods-page/mods-page.component';

/** Маршруты каталога режимов и материалов. */
export const modsRoutes: BaseRoutes = [
  {
    providers: [provideTranslations(MODS_TRANSLATIONS)],
    path: '',
    component: ModsListComponent,
    data: {
      seo: {
        title: 'Моды и наборы текстур',
        description:
          'Наборы текстур и дополнения сообщества для создания карт настольных ролевых игр.',
        index: true,
        canonicalPath: '/mods',
      },
    },
  },
  {
    providers: [provideTranslations(MODS_TRANSLATIONS)],
    path: ':id',
    component: ModsPageComponent,
    data: {
      seo: {
        title: 'Набор текстур',
        description: 'Описание и материалы набора текстур для карт НРИ.',
        index: true,
        type: 'article',
      },
    },
  },
];
