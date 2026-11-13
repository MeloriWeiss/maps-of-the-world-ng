import { createHash } from 'node:crypto';
import { readFile, readdir, realpath, stat } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { validateUploadedImage } from '@wm/api/shared';
import {
  TEXTURE_IMPORT_DIRECTORY,
  TEXTURE_IMPORT_FOLDERS,
  TEXTURE_IMPORT_MANIFEST,
  TEXTURE_IMPORT_MAX_FILE_BYTES,
  TEXTURE_IMPORT_MAX_TOTAL_BYTES,
} from './consts';
import type { PreparedTextureImport, TextureImportEntry } from './interfaces';

/** Отделяет проверку внешнего JSON от работы с типизированными записями. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Проверяет только поля, необходимые для безопасного импорта файла. */
function isEntry(value: unknown): value is TextureImportEntry {
  if (!isRecord(value)) return false;
  return (
    typeof value['id'] === 'string' &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value['id']) &&
    typeof value['name'] === 'string' &&
    value['name'].length > 0 &&
    value['name'].length <= 200 &&
    typeof value['file'] === 'string' &&
    (value['kind'] === 'SURFACE' || value['kind'] === 'STAMP') &&
    [value['width'], value['height'], value['bytes']].every(
      (number) =>
        typeof number === 'number' &&
        Number.isSafeInteger(number) &&
        number > 0,
    )
  );
}

/** Не разрешает выход из assets, в том числе через символьные ссылки. */
async function containedPath(root: string, file: string) {
  const path = await realpath(resolve(root, file));
  const local = relative(root, path);
  if (
    !local ||
    local === '..' ||
    local.startsWith(`..${sep}`) ||
    isAbsolute(local)
  ) {
    throw new Error(`Путь выходит за каталог текстур: ${file}`);
  }
  return path;
}

/** Собирает все файлы покрытий и штампов, чтобы новый PNG не был молча пропущен. */
async function listFiles(root: string, directory: string): Promise<string[]> {
  const entries = await readdir(await containedPath(root, directory), {
    withFileTypes: true,
  });
  const files: string[] = [];
  for (const entry of entries) {
    const file = `${directory}/${entry.name}`;
    if (entry.isDirectory()) files.push(...(await listFiles(root, file)));
    else if (entry.name.toLowerCase().endsWith('.png')) files.push(file);
  }
  return files;
}

/**
 * Проверяет все готовые текстуры до создания аккаунта, наборов и объектов MinIO.
 * Атлас в sources намеренно не импортируется. Размеры PNG сверяются с IHDR,
 * а ограничение общего объёма не позволяет держать неограниченный набор в памяти.
 */
export async function prepareTextureImport(): Promise<PreparedTextureImport[]> {
  const root = await realpath(resolve(process.cwd(), TEXTURE_IMPORT_DIRECTORY));
  const manifest: unknown = JSON.parse(
    await readFile(resolve(root, TEXTURE_IMPORT_MANIFEST), 'utf8'),
  );
  if (
    !isRecord(manifest) ||
    manifest['version'] !== 1 ||
    !Array.isArray(manifest['assets'])
  ) {
    throw new Error('Некорректный манифест текстур');
  }
  const ids = new Set<string>();
  const files = new Set<string>();
  const prepared: PreparedTextureImport[] = [];
  let totalBytes = 0;
  for (const entry of manifest['assets']) {
    if (!isEntry(entry))
      throw new Error('Некорректная запись манифеста текстур');
    const folder = entry.kind === 'SURFACE' ? 'surfaces' : 'stamps';
    if (
      !entry.file.startsWith(`${folder}/`) ||
      !entry.file.endsWith('.png') ||
      entry.file.includes('\\') ||
      entry.file.split('/').some((part) => part === '..' || part === '.')
    ) {
      throw new Error(
        `Тип или путь текстуры не соответствует каталогу: ${entry.file}`,
      );
    }
    if (ids.has(entry.id) || files.has(entry.file))
      throw new Error(`Дубликат в манифесте: ${entry.id}`);
    ids.add(entry.id);
    files.add(entry.file);
    totalBytes += entry.bytes;
    if (
      entry.bytes > TEXTURE_IMPORT_MAX_FILE_BYTES ||
      totalBytes > TEXTURE_IMPORT_MAX_TOTAL_BYTES
    ) {
      throw new Error('Превышен допустимый объём импорта текстур');
    }
    const path = await containedPath(root, entry.file);
    const file = await stat(path);
    if (!file.isFile() || file.size !== entry.bytes) {
      throw new Error(`Размер файла не совпадает с манифестом: ${entry.file}`);
    }
    const body = await readFile(path);
    validateUploadedImage({
      originalname: entry.file,
      mimetype: 'image/png',
      size: body.length,
      buffer: body,
    });
    if (
      body.length !== entry.bytes ||
      body.length < 24 ||
      body.toString('ascii', 12, 16) !== 'IHDR' ||
      body.readUInt32BE(16) !== entry.width ||
      body.readUInt32BE(20) !== entry.height
    ) {
      throw new Error(
        `Метаданные PNG не совпадают с манифестом: ${entry.file}`,
      );
    }
    prepared.push({
      ...entry,
      body,
      sha256: createHash('sha256').update(body).digest('hex'),
    });
  }
  const actual = (
    await Promise.all(
      TEXTURE_IMPORT_FOLDERS.map((folder) => listFiles(root, folder)),
    )
  ).flat();
  if (actual.length !== files.size || actual.some((file) => !files.has(file))) {
    throw new Error(
      'Не все PNG из surfaces/stamps перечислены в манифесте. Обновите manifest.json.',
    );
  }
  if (!prepared.length) throw new Error('Манифест не содержит текстур');
  return prepared;
}
