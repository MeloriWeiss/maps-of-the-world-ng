import { MAPS_TRANSLATIONS } from '../i18n/maps-translations';
import { provideTranslations } from '@wm/web/shared';
import type { BaseRoutes } from '@wm/web/shared';
import { MapsCatalogPageComponent } from '../feature-maps-catalog-page/maps-catalog-page/maps-catalog-page.component';
import { MapDetailsPageComponent } from '../feature-map-details-page/map-details-page/map-details-page.component';

/** Маршруты каталога карт. */
export const mapsRoutes: BaseRoutes = [
  {
    providers: [provideTranslations(MAPS_TRANSLATIONS)],
    path: '',
    pathMatch: 'full',
    component: MapsCatalogPageComponent,
    data: {
      seo: {
        title: 'Карты сообщества',
        description:
          'Каталог опубликованных карт сообщества для настольных ролевых игр.',
        index: true,
        canonicalPath: '/maps',
      },
    },
  },
  {
    path: ':id',
    providers: [provideTranslations(MAPS_TRANSLATIONS)],
    component: MapDetailsPageComponent,
    data: {
      seo: {
        title: 'Карта сообщества',
        description: 'Карта сообщества GameMaster Helper.',
        index: false,
      },
    },
  },
];
