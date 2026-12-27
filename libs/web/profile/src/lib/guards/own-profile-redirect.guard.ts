import { inject } from '@angular/core';
import { PRIMARY_OUTLET, Router, UrlSegment } from '@angular/router';
import type { CanActivateFn } from '@angular/router';
import { CurrentAccountStore } from '@wm/web/data-access/profile';

/**
 * Открывает собственный профиль через маршрут me, если ссылка содержит ID
 * пользователя из восстановленного сеанса. Вкладка, параметры и фрагмент сохраняются.
 */
export const redirectOwnProfile: CanActivateFn = (route, state) => {
  const profileId = route.parent?.paramMap.get('id');
  const user = inject(CurrentAccountStore).user();
  if (!user || profileId !== String(user.id)) return true;

  const url = inject(Router).parseUrl(state.url);
  const segments = url.root.children[PRIMARY_OUTLET]?.segments;
  const profileSegment = segments?.[1];
  if (
    !segments ||
    segments[0]?.path !== 'profile' ||
    !profileSegment ||
    profileSegment.path !== profileId
  )
    return true;

  segments[1] = new UrlSegment('me', profileSegment.parameters);
  return url;
};
