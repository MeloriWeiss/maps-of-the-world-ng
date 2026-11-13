import {
  computed,
  DestroyRef,
  inject,
  Injectable,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, Validators } from '@angular/forms';
import { finalize, map, of, switchMap, tap } from 'rxjs';
import { TexturePacksService } from '../services/texture-packs.service';
import type { TexturePack } from '../interfaces';
import { texturePackError } from '../utils/texture-pack-error';

/** Локальное состояние добавления текстуры: загружает личные наборы и координирует создание/копирование. */
@Injectable()
export class TextureCopyStore {
  #api = inject(TexturePacksService);
  #destroyRef = inject(DestroyRef);
  readonly packs = signal<TexturePack[]>([]);
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly selectedPackId = signal<string | null>(null);
  readonly creatingNew = signal(false);
  #createdPack = signal<{ id: string; name: string } | null>(null);
  readonly newPackName = new FormControl('Сохранённые текстуры', {
    nonNullable: true,
    validators: [
      Validators.required,
      Validators.pattern(/\S/),
      Validators.maxLength(120),
    ],
  });
  readonly options = computed(() => {
    const packs = this.packs();
    const created = this.#createdPack();
    return (
      created && !packs.some((pack) => pack.id === created.id)
        ? [...packs, created]
        : packs
    ).map((pack) => ({ value: pack.id, label: pack.name }));
  });

  /** Сохранённые изображения разрешены только в личных неопубликованных наборах. */
  load(packName?: string) {
    this.loading.set(true);
    this.error.set('');
    this.#api
      .listMine()
      .pipe(
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.#destroyRef),
      )
      .subscribe({
        next: (packs) => {
          const privatePacks = packs.filter((pack) => !pack.isPublished);
          this.packs.set(privatePacks);
          this.selectedPackId.set(privatePacks[0]?.id ?? null);
          this.creatingNew.set(!!packName || privatePacks.length === 0);
          if (packName) this.newPackName.setValue(packName.slice(0, 120));
        },
        error: () => this.error.set('Не удалось загрузить ваши наборы.'),
      });
  }

  /** При создании нового набора повторная попытка копирования использует уже созданный набор. */
  save(sourceTextureId: string, sourcePackId = '') {
    this.busy.set(true);
    this.error.set('');
    const destination = this.creatingNew()
      ? this.#api.create({ name: this.newPackName.value.trim() }).pipe(
          tap((pack) => {
            this.selectedPackId.set(pack.id);
            this.#createdPack.set({ id: pack.id, name: pack.name });
            this.creatingNew.set(false);
          }),
        )
      : of({ id: this.selectedPackId() });
    return destination.pipe(
      switchMap((pack) => {
        if (!pack.id) throw new Error('Выберите личный набор');
        return sourcePackId
          ? this.#api
              .addPackCopy(pack.id, sourcePackId)
              .pipe(map((result) => result.added))
          : this.#api
              .addCopy(pack.id, sourceTextureId)
              .pipe(map((result) => (result.alreadyExists ? 0 : 1)));
      }),
      tap({
        error: (error: unknown) => {
          this.error.set(
            texturePackError(
              error,
              'Не удалось добавить текстуры. Возможно, источник снят с публикации.',
            ),
          );
        },
      }),
      finalize(() => this.busy.set(false)),
    );
  }
}
