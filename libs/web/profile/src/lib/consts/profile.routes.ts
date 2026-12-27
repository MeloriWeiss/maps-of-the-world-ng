import { PROFILE_TRANSLATIONS } from '../i18n/profile-translations';
import { provideTranslations } from '@wm/web/shared';
import type { BaseRoutes } from '@wm/web/shared';
import { redirectOwnProfile } from '../guards/own-profile-redirect.guard';
import {
  ProfilePageMapsComponent,
  ProfilePageFavouriteComponent,
  ProfilePageLayoutComponent,
  ProfilePageTexturePacksComponent,
  ProfilePageEditComponent,
} from '../feature-profile-page';

/** Маршруты страниц профиля пользователя. */
export const profileRoutes: BaseRoutes = [
  {
    providers: [provideTranslations(PROFILE_TRANSLATIONS)],
    path: '',
    component: ProfilePageLayoutComponent,
    canActivate: [redirectOwnProfile],
    children: [
      {
        path: '',
        redirectTo: 'maps',
        pathMatch: 'full',
      },
      {
        path: 'edit',
        component: ProfilePageEditComponent,
      },
      {
        path: 'maps',
        component: ProfilePageMapsComponent,
      },
      {
        path: 'texture-packs',
        component: ProfilePageTexturePacksComponent,
      },
      {
        path: 'favourite',
        component: ProfilePageFavouriteComponent,
      },
    ],
  },
];
