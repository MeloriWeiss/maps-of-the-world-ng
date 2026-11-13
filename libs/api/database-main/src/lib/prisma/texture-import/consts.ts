/** Зарезервированный обычный аккаунт локальной библиотеки; существующий пароль не меняется. */
export const TEXTURE_IMPORT_PROFILE = {
  email: 'textures@example.com',
  username: 'texture_library',
  nickname: 'Библиотека текстур',
  bio: 'Локальная библиотека текстур из assets/texture-packs. Создана dev-импортом.',
} as const;

/** Пути вычисляются относительно корня workspace, как и у полного сида. */
export const TEXTURE_IMPORT_DIRECTORY = 'assets/texture-packs';
export const TEXTURE_IMPORT_MANIFEST = 'manifest.json';
export const TEXTURE_IMPORT_FOLDERS = ['surfaces', 'stamps'] as const;
export const TEXTURE_IMPORT_MAX_FILE_BYTES = 32 * 1024 * 1024;
export const TEXTURE_IMPORT_MAX_TOTAL_BYTES = 128 * 1024 * 1024;

/** Namespace UUIDv5 отделяет импорт от пользовательских загрузок и старого сида. */
export const TEXTURE_IMPORT_NAMESPACE = '8463db59-6440-5d0c-8349-562953f7c563';

export const TEXTURE_IMPORT_PACKS = [
  {
    kind: 'SURFACE',
    name: 'Базовые покрытия',
    description: 'Все покрытия из assets/texture-packs/surfaces.',
  },
  {
    kind: 'STAMP',
    name: 'Базовые штампы',
    description:
      'Деревья, горы, реки, дом и мебель из assets/texture-packs/stamps.',
  },
] as const;
