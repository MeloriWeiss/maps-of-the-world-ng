import type { MAPS_RU } from './maps.ru';

/** Английские подписи интерфейса раздела maps; пользовательский контент не переводится. */
export const MAPS_EN = {
  'maps.publicLibrary': 'Public library',
  'maps.communityMaps': 'Community maps',
  'maps.exploreWorldsPublishedByOtherCreatorsAndFindInspiration':
    'Explore worlds published by other creators and find inspiration for your own maps.',
  'maps.loadingPublishedMaps': 'Loading published maps…',
  'maps.couldNotLoadTheCatalogue': 'Could not load the catalogue.',
  'maps.retry': 'Retry',
  'maps.noPublishedMapsYet': 'No published maps yet',
  'maps.worldsWillAppearInThisLibraryWhenCreatorsShare':
    'Worlds will appear in this library when creators share them.',
  'maps.createYourFirstMap': 'Create your first map',
  'maps.publishedMaps': 'Published maps',
  'maps.openMap': 'Open map “',
  'maps.openMap2': 'Open map',
  'maps.likes': 'likes',
  'maps.map.openLabel': 'Open map “{{name}}”',
} satisfies Readonly<Record<keyof typeof MAPS_RU, string>>;
