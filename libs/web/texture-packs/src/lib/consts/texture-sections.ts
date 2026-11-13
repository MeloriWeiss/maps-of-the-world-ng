import type { TextureSectionDefinition } from '../interfaces/texture-section';

/** Подписи и виды текстур, отображаемые в галерее. */
export const textureSectionDefinitions: readonly TextureSectionDefinition[] = [
  {
    kind: 'SURFACE',
    title: 'texture-packs.sections.terrain.title',
    description: 'texture-packs.sections.terrain.description',
    moveLabel: 'texture-packs.sections.moveToImages',
    moveTo: 'STAMP',
  },
  {
    kind: 'STAMP',
    title: 'texture-packs.sections.images.title',
    description: 'texture-packs.sections.images.description',
    moveLabel: 'texture-packs.sections.moveToTerrain',
    moveTo: 'SURFACE',
  },
];
