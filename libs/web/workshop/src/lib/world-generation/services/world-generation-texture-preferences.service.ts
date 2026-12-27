import { HttpClient, HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  MultiTextureWorldGenerationConfig,
  TextureKind,
  WorldTextureRole,
} from '@wm/shared/workshop';
import { worldGenerationLimits } from '@wm/shared/workshop';
import { CurrentAccountStore } from '@wm/web/data-access/profile';
import {
  accountStorageKey,
  BROWSER_STORAGE_KEYS,
  BYPASS_GLOBAL_ERROR,
} from '@wm/web/data-access/shared';
import { LocalStorageService } from '@wm/web/shared';
import { catchError, from, map, mergeMap, of, timeout, toArray } from 'rxjs';
import { WORLD_TEXTURE_ROLES } from '../consts/world-generation';

type TextureAssignments = MultiTextureWorldGenerationConfig['textures'];
type SavedTextureIds = Partial<Record<WorldTextureRole, string[]>>;

interface AvailableTexture {
  id: string;
  name: string;
  kind: TextureKind;
  width: number | null;
  height: number | null;
  isAvailableForNewUse: boolean;
}

const metadataConcurrency = 6;
const restoreTimeoutMs = 8000;

/** Запоминает последние назначения текстур отдельно для каждого аккаунта. */
@Injectable({ providedIn: 'root' })
export class WorldGenerationTexturePreferencesService {
  readonly #account = inject(CurrentAccountStore);
  readonly #storage = inject(LocalStorageService);
  readonly #http = inject(HttpClient);

  /** Сохраняет идентификаторы по ролям после подтверждения генерации. */
  save(textures: TextureAssignments) {
    const key = this.#key();
    if (!key) return;

    const saved: SavedTextureIds = {};
    for (const { role } of WORLD_TEXTURE_ROLES) {
      saved[role] = textures[role]?.map(({ textureId }) => textureId) ?? [];
    }
    this.#storage.write(key, JSON.stringify(saved));
  }

  /**
   * Восстанавливает только доступные для нового использования текстуры.
   * Названия и пропорции берутся из актуальных метаданных, а масштаб из роли.
   */
  restore() {
    const key = this.#key();
    const saved = key ? this.#read(key) : {};
    const ids = [...new Set(Object.values(saved).flat())];
    if (!ids.length) return null;

    const context = new HttpContext().set(BYPASS_GLOBAL_ERROR, true);
    return from(ids).pipe(
      mergeMap(
        (id) =>
          this.#http
            .get<AvailableTexture>(`/api/textures/${encodeURIComponent(id)}`, {
              context,
            })
            .pipe(catchError(() => of(null))),
        metadataConcurrency,
      ),
      toArray(),
      timeout(restoreTimeoutMs),
      map((items): TextureAssignments => {
        if (key !== this.#key()) return {};

        const available = new Map<string, AvailableTexture>();
        for (const item of items) {
          if (item?.isAvailableForNewUse) available.set(item.id, item);
        }

        const textures: TextureAssignments = {};
        for (const { role, kind, defaultScale } of WORLD_TEXTURE_ROLES) {
          textures[role] = (saved[role] ?? []).flatMap((id) => {
            const item = available.get(id);
            if (!item || item.kind !== kind) return [];

            const ratio =
              item.width && item.height ? item.height / item.width : 1;
            return [
              {
                textureId: item.id,
                name: item.name.slice(0, 200),
                scale: defaultScale,
                aspectRatio: Math.max(0.01, Math.min(100, ratio)),
              },
            ];
          });
        }
        return textures;
      }),
      catchError(() => of<TextureAssignments>({})),
    );
  }

  /** Ограничивает локальные значения известными ролями и лимитами рецепта. */
  #read(key: string): SavedTextureIds {
    const raw = this.#storage.read(key);
    if (!raw) return {};

    try {
      const value: unknown = JSON.parse(raw);
      if (value === null || typeof value !== 'object') return {};

      const saved: SavedTextureIds = {};
      for (const { role } of WORLD_TEXTURE_ROLES) {
        const ids: unknown = Object.getOwnPropertyDescriptor(
          value,
          role,
        )?.value;
        if (!Array.isArray(ids)) continue;

        const validIds = ids.filter(
          (id): id is string =>
            typeof id === 'string' && id.length > 0 && id.length <= 80,
        );
        saved[role] = [...new Set(validIds)].slice(
          0,
          worldGenerationLimits.textureVariants,
        );
      }
      return saved;
    } catch {
      return {};
    }
  }

  /** Привязывает выбор к текущему аккаунту, как и локальные черновики Workshop. */
  #key() {
    const accountId = this.#account.user()?.id;
    return accountId === undefined
      ? null
      : accountStorageKey(
          BROWSER_STORAGE_KEYS.local.workshop.generationTexturesPrefix,
          accountId,
        );
  }
}
