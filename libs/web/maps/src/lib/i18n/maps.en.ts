import type { MAPS_RU } from './maps.ru';

/** Английские подписи интерфейса раздела maps; пользовательский контент не переводится. */
export const MAPS_EN = {
  'maps.publicLibrary': 'Public library',
  'maps.communityMaps': 'Community maps',
  'maps.exploreWorldsPublishedByOtherCreatorsAndFindInspiration':
    'Explore worlds published by other creators and find inspiration for your own maps.',
  'maps.loadingPublishedMaps': 'Loading published maps…',
  'maps.couldNotLoadTheCatalogue': 'Could not load the catalogue',
  'maps.retry': 'Retry',
  'maps.noPublishedMapsYet': 'No published maps yet',
  'maps.worldsWillAppearInThisLibraryWhenCreatorsShare':
    'Worlds will appear in this library when creators share them',
  'maps.createYourFirstMap': 'Create your first map',
  'maps.publishedMaps': 'Published maps',
  'maps.openMap': 'Open map “',
  'maps.openMap2': 'Open map',
  'maps.likes': 'likes',
  'maps.map.openLabel': 'Open map “{{name}}”',
  'maps.map.backToCatalogue': 'All maps',
  'maps.map.loading': 'Loading map…',
  'maps.map.unavailable': 'Could not open the map',
  'maps.map.notFound': 'Map not found',
  'maps.map.coverAlt': 'Overview of the map “{{name}}”',
  'maps.map.noCover': 'Preview unavailable',
  'maps.map.backToMyMaps': 'My maps',
  'maps.map.author': 'Author',
  'maps.map.published': 'Published',
  'maps.map.draft': 'Draft',
  'maps.map.edit': 'Open in Workshop',
  'maps.map.description': 'About this map',
  'maps.map.settings': 'Map settings',
  'maps.map.allowCopy': 'Allow copying',
  'maps.map.allowCopyHint':
    'Other users can save a personal copy of the published map.',
  'maps.map.saveSettings': 'Save',
  'maps.map.saving': 'Saving…',
  'maps.map.settingsSaved': 'Settings saved',
  'maps.map.settingsError': 'Could not save settings. Try again.',
} satisfies Readonly<Record<keyof typeof MAPS_RU, string>>;
