import 'dotenv/config';
import { disconnectSeedClient, prisma } from './seed/client';
import { importDevelopmentTextures } from './texture-import/import-textures';

/** Отдельная точка входа: импортирует изображения без запуска полного сида. */
importDevelopmentTextures(prisma)
  .catch((error: unknown) => {
    console.error(
      `Импорт текстур не завершён: ${error instanceof Error ? error.message : 'неизвестная ошибка'}`,
    );
    process.exitCode = 1;
  })
  .finally(disconnectSeedClient);
