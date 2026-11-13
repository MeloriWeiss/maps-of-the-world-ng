import type { TextureKind } from '@wm/shared/workshop';

/** Минимальный контракт манифеста; рекомендации для генерации остаются в исходном JSON. */
export interface TextureImportEntry {
  id: string;
  name: string;
  file: string;
  kind: TextureKind;
  width: number;
  height: number;
  bytes: number;
}

/** Проверенный PNG целиком готов к загрузке до начала изменений БД. */
export interface PreparedTextureImport extends TextureImportEntry {
  body: Buffer;
  sha256: string;
}

/** Счётчики позволяют проверить повторный запуск без дублирования записей. */
export interface TextureImportResult {
  accountId: number;
  created: number;
  skipped: number;
  packs: number;
}
