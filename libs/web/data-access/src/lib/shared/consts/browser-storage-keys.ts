/**
 * Единый web-конфиг ключей браузерных хранилищ, сгруппированный по доменам.
 *
 * Строковые значения являются контрактом сохранённых данных: изменение требует
 * отдельной миграции. Ключи sessionStorage относятся к посещениям, не к авторизации.
 */
export const BROWSER_STORAGE_KEYS = {
  local: {
    theme: 'theme',
    language: 'gmhelper.language',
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
