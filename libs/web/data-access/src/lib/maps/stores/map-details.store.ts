import { HttpContext, HttpErrorResponse } from '@angular/common/http';
import {
  computed,
  DestroyRef,
  inject,
  Injectable,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, finalize, of, tap } from 'rxjs';
import type { Observable } from 'rxjs';
import { BYPASS_GLOBAL_ERROR } from '../../shared';
import type { MapDetails } from '../interfaces';
import { MapsService } from '../services/maps.service';

/** Хранит данные открытой карты и черновик её настроек до явного сохранения. */
@Injectable()
export class MapDetailsStore {
  readonly #api = inject(MapsService);
  readonly #destroyRef = inject(DestroyRef);
  readonly #map = signal<MapDetails | null | undefined>(undefined);
  readonly #notFound = signal(false);
  readonly #copyDraft = signal<boolean | null>(null);
  readonly #saving = signal(false);
  readonly #saveStatus = signal<'saved' | 'error' | null>(null);
  readonly map = this.#map.asReadonly();
  readonly notFound = this.#notFound.asReadonly();
  readonly saving = this.#saving.asReadonly();
  readonly saveStatus = this.#saveStatus.asReadonly();
  readonly allowCopy = computed(
    () => this.#copyDraft() ?? this.#map()?.allowCopy ?? false,
  );
  readonly hasChanges = computed(() => {
    const draft = this.#copyDraft();
    return draft !== null && draft !== this.#map()?.allowCopy;
  });

  /** Загружает данные карты и сбрасывает черновик предыдущей страницы. */
  load(id: number) {
    const validId = Number.isSafeInteger(id) && id > 0;
    this.#notFound.set(!validId);
    this.#map.set(undefined);
    this.#copyDraft.set(null);
    this.#saveStatus.set(null);
    const request: Observable<MapDetails | null> = validId
      ? this.#api.getDetails(id, this.#quietContext())
      : of(null);
    return request.pipe(
      catchError((error: unknown) => {
        this.#notFound.set(
          error instanceof HttpErrorResponse && error.status === 404,
        );
        return of(null);
      }),
      tap((map) => this.#map.set(map)),
    );
  }

  /** Меняет только локальное значение переключателя. */
  setAllowCopy(value: boolean) {
    this.#copyDraft.set(value);
    this.#saveStatus.set(null);
  }

  /** Записывает настройку только после подтверждения в форме владельца. */
  saveSettings() {
    const map = this.#map();
    if (!map?.isOwner || this.#saving() || !this.hasChanges()) return;

    this.#saving.set(true);
    this.#saveStatus.set(null);
    this.#api
      .updateSettings(map.id, this.allowCopy(), this.#quietContext())
      .pipe(
        finalize(() => this.#saving.set(false)),
        takeUntilDestroyed(this.#destroyRef),
      )
      .subscribe({
        next: ({ allowCopy }) => {
          if (this.#map()?.id !== map.id) return;
          this.#map.set({ ...map, allowCopy });
          this.#copyDraft.set(null);
          this.#saveStatus.set('saved');
        },
        error: () => {
          if (this.#map()?.id === map.id) this.#saveStatus.set('error');
        },
      });
  }

  #quietContext() {
    return new HttpContext().set(BYPASS_GLOBAL_ERROR, true);
  }
}
