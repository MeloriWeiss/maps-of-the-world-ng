import { TranslatePipe, I18nService, TranslationService } from '@wm/web/shared';
import type { MapList } from './profile-page-maps.component.types';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { MapsService, MapSummary } from '@wm/web/data-access/maps';
import {
  ConfirmationModalComponent,
  EmptyStateComponent,
  ModalService,
  SuccessToastComponent,
  SvgComponent,
  ToastService,
} from '@wm/web/common-ui';
import { firstValueFrom } from 'rxjs';

/** Список карт пользователя с переключением между черновиками и публикациями. */
@Component({
  host: { '[attr.lang]': 'uiLanguage()' },
  selector: 'wm-profile-page-maps',
  imports: [TranslatePipe, RouterLink, EmptyStateComponent, SvgComponent],
  templateUrl: './profile-page-maps.component.html',
  styleUrl: './profile-page-maps.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfilePageMapsComponent {
  readonly translations = inject(TranslationService);
  readonly uiLanguage = inject(I18nService).language;
  #mapsService = inject(MapsService);
  #route = inject(ActivatedRoute);
  #destroyRef = inject(DestroyRef);
  #modalService = inject(ModalService);
  #toastService = inject(ToastService);

  readonly profileId =
    this.#route.parent?.parent?.snapshot.paramMap.get('id') ?? 'me';
  readonly isOwnProfile = this.profileId === 'me';
  readonly maps = signal<MapSummary[]>([]);
  readonly activeList = signal<MapList>(
    this.isOwnProfile ? 'drafts' : 'published',
  );
  readonly isLoading = signal(true);
  readonly publishingMapId = signal<number | null>(null);
  readonly deletingMapId = signal<number | null>(null);
  readonly updatingLikeId = signal<number | null>(null);
  readonly errorMessage = signal<string | null>(null);
  readonly draftMaps = computed(() =>
    this.maps().filter((map) => !map.isPublished),
  );
  readonly publishedMaps = computed(() =>
    this.maps().filter((map) => map.isPublished),
  );
  readonly visibleMaps = computed(() =>
    this.activeList() === 'drafts' ? this.draftMaps() : this.publishedMaps(),
  );

  constructor() {
    this.loadMaps();
  }

  loadMaps() {
    this.isLoading.set(true);
    this.errorMessage.set(null);
    const maps$ = this.isOwnProfile
      ? this.#mapsService.listMine()
      : this.#mapsService.listPublicByAuthor(Number(this.profileId));

    maps$
      .pipe(
        finalize(() => this.isLoading.set(false)),
        takeUntilDestroyed(this.#destroyRef),
      )
      .subscribe({
        next: (maps) => this.maps.set(maps),
        error: () => this.errorMessage.set('profile.couldNotLoadMaps'),
      });
  }

  selectList(list: MapList) {
    this.activeList.set(list);
  }

  togglePublication(map: MapSummary) {
    if (this.publishingMapId() !== null || (map.isCopy && !map.isPublished))
      return;

    this.publishingMapId.set(map.id);
    this.errorMessage.set(null);
    this.#mapsService
      .updatePublication(map.id, !map.isPublished)
      .pipe(
        finalize(() => this.publishingMapId.set(null)),
        takeUntilDestroyed(this.#destroyRef),
      )
      .subscribe({
        next: () => {
          this.activeList.set(map.isPublished ? 'drafts' : 'published');
          this.loadMaps();
        },
        error: () =>
          this.errorMessage.set('profile.couldNotChangeMapPublicationStatus'),
      });
  }

  toggleLike(map: MapSummary) {
    if (this.isOwnProfile || this.updatingLikeId()) return;

    this.updatingLikeId.set(map.id);
    this.errorMessage.set(null);
    const request = map.isLiked
      ? this.#mapsService.unlike(map.id)
      : this.#mapsService.like(map.id);
    request
      .pipe(
        finalize(() => this.updatingLikeId.set(null)),
        takeUntilDestroyed(this.#destroyRef),
      )
      .subscribe({
        next: ({ isLiked, likesCount }) =>
          this.maps.update((maps) =>
            maps.map((item) =>
              item.id === map.id ? { ...item, isLiked, likesCount } : item,
            ),
          ),
        error: () => this.errorMessage.set('profile.couldNotUpdateTheMapLike'),
      });
  }

  async removeMap(map: MapSummary) {
    const confirmed = await firstValueFrom(
      this.#modalService.show<boolean>(ConfirmationModalComponent, {
        title: this.translations.translate('profile.dialogs.deleteMap.title', {
          name: map.name,
        }),
        subtitle: this.translations.translate(
          'profile.dialogs.deleteMap.description',
        ),
        agreeBtnText: this.translations.translate(
          'profile.dialogs.deleteMap.confirm',
        ),
        rejectBtnText: this.translations.translate('profile.cancel'),
      }),
    );
    if (!confirmed || this.deletingMapId() !== null) return;

    this.deletingMapId.set(map.id);
    this.errorMessage.set(null);
    this.#mapsService
      .removeOwned(map.id)
      .pipe(
        finalize(() => this.deletingMapId.set(null)),
        takeUntilDestroyed(this.#destroyRef),
      )
      .subscribe({
        next: () => {
          this.maps.update((maps) => maps.filter(({ id }) => id !== map.id));
          this.#toastService.show(SuccessToastComponent, {
            message: this.translations.translate(
              'profile.notifications.mapDeleted',
              {
                name: map.name,
              },
            ),
          });
        },
        error: () => this.errorMessage.set('profile.couldNotDeleteMap'),
      });
  }
}
