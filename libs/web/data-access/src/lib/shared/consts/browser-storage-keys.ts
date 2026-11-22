/**
 * Единый web-конфиг ключей браузерных хранилищ, сгруппированный по доменам.
 *
 * Строковые значения являются контрактом сохранённых данных: изменение требует
 * отдельной миграции. Ключи sessionStorage относятся к посещениям, не к авторизации.
 */
export const BROWSER_STORAGE_KEYS = {
  local: {
    preferences: {
      appearance: { theme: 'theme' },
      localization: { language: 'gmhelper.language' },
      motion: {
        decorativeAnimationsDisabled: 'gmhelper.decorativeAnimationsDisabled',
      },
    },
    privacy: {
      noticeVersion: 'wm-privacy-notice-version',
    },
    siteVisits: {
      visitorId: 'wm-site-visitor-id',
    },
    workshop: {
      mapId: 'workshop-map-id',
      nodes: 'nodes',
      shapes: 'shapes',
    },
    forum: {
      draftPrefix: 'gmhelper.forum-draft.',
    },
  },
  session: {
    siteVisits: {
      visitId: 'wm-site-visit-id',
    },
  },
} as const;
