import { WORKSHOP_TRANSLATIONS } from '../i18n/workshop-translations';
import { provideTranslations } from '@wm/web/shared';
import type { BaseRoutes } from '@wm/web/shared';
import { confirmUnsavedChanges } from '@wm/web/shared';
import { WorkshopPageComponent } from '../feature-workshop-page/workshop-page/workshop-page.component';

/** Маршруты редактора Workshop. */
export const workshopRoutes: BaseRoutes = [
  {
    providers: [provideTranslations(WORKSHOP_TRANSLATIONS)],
    path: '',
    component: WorkshopPageComponent,
    canDeactivate: [confirmUnsavedChanges],
    data: {
      seo: {
        title: 'Редактор карты',
        description: 'Редактор карт GameMaster Helper.',
        index: false,
      },
    },
  },
];
