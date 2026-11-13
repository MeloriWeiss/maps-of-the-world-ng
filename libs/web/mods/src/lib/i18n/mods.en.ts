import type { MODS_RU } from './mods.ru';

/** Английские подписи интерфейса раздела mods; пользовательский контент не переводится. */
export const MODS_EN = {
  'mods.homeModsDwarfVillage': 'Home > Mods > Dwarf village',
  'mods.selectAFilter': 'Select a filter...',
  'mods.newTexturePack': 'New texture pack',
  'mods.back': 'Back',
  'mods.filters': 'Filters',
  'mods.catalog.title': 'Texture packs {{from}}–{{to}} of {{total}}',
  'mods.card.description':
    'Textures for houses, roads, scenery and props in a dwarf village',
} satisfies Readonly<Record<keyof typeof MODS_RU, string>>;
