import {
  TranslationsDirective,
  TranslatePipe,
  I18nService,
  TranslationService,
} from '@wm/web/shared';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import {
  ActivatedRoute,
  NavigationEnd,
  Router,
  RouterLink,
  RouterOutlet,
} from '@angular/router';
import {
  ConfirmationModalComponent,
  ErrorToastComponent,
  ModalService,
  PopoverComponent,
  SuccessToastComponent,
  SvgComponent,
  TabItem,
  TabsComponent,
  ToastService,
} from '@wm/web/common-ui';
import {
  CurrentAccountStore,
  ProfileService,
} from '@wm/web/data-access/profile';
import { ProfileSummaryDto } from '@wm/shared/accounts';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { filter, finalize, firstValueFrom, map } from 'rxjs';
import { formatProfileMemberSince } from '../../utils/profile-member-since';

const emptySummary: ProfileSummaryDto = {
  nickname: '',
  avatarUrl: null,
  bio: null,
  createdAt: '',
  likesReceived: 0,
  publishedMapsCount: 0,
  publishedTexturePacksCount: 0,
};

/** Оболочка собственного или публичного профиля с навигацией и управлением аватаром. */
@Component({
  host: { '[attr.lang]': 'uiLanguage()' },
  selector: 'wm-profile-page-layout',
  imports: [
    TranslationsDirective,
    TranslatePipe,
    RouterOutlet,
    RouterLink,
    SvgComponent,
    PopoverComponent,
    TabsComponent,
  ],
  templateUrl: './profile-page-layout.component.html',
  styleUrl: './profile-page-layout.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfilePageLayoutComponent {
  readonly translations = inject(TranslationService);
  readonly uiLanguage = inject(I18nService).language;
  #route = inject(ActivatedRoute);
  #router = inject(Router);
  #profileService = inject(ProfileService);
  #currentAccountStore = inject(CurrentAccountStore);
  #destroyRef = inject(DestroyRef);
  #modalService = inject(ModalService);
  #toastService = inject(ToastService);
  #publicSummary = signal<ProfileSummaryDto>(emptySummary);

  readonly isEditing = toSignal(
    this.#router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects.endsWith('/edit')),
    ),
    { initialValue: this.#router.url.endsWith('/edit') },
  );
  readonly profileId = this.#route.parent?.snapshot.paramMap.get('id') ?? 'me';
  readonly isOwnProfile = this.profileId === 'me';
  readonly profileTabs = computed<readonly TabItem[]>(() => [
    {
      id: 'maps',
      label: this.translations.translate('profile.maps2'),
      routerLink: ['maps'],
    },
    {
      id: 'texture-packs',
      label: this.translations.translate('profile.texturePacks2'),
      routerLink: ['texture-packs'],
    },
    ...(this.isOwnProfile
      ? [
          {
            id: 'favourite',
            label: this.translations.translate('profile.liked'),
            routerLink: ['favourite'],
          },
        ]
      : []),
  ]);
  readonly summary = computed(() =>
    this.isOwnProfile
      ? (this.#currentAccountStore.profile() ?? emptySummary)
      : this.#publicSummary(),
  );
  readonly isAvatarUpdating = signal(false);
  readonly memberSince = computed(() =>
    formatProfileMemberSince(this.summary().createdAt, this.uiLanguage()),
  );

  constructor() {
    if (this.isOwnProfile) {
      if (!this.#currentAccountStore.profile()) {
        this.#currentAccountStore.reloadProfile();
      }

      return;
    }

    this.#profileService
      .getProfileSummary(Number(this.profileId))
      .pipe(takeUntilDestroyed(this.#destroyRef))
      .subscribe({ next: (summary) => this.#publicSummary.set(summary) });
  }

  selectAvatar(event: Event) {
    const input = event.target;
    if (!(input instanceof HTMLInputElement)) return;

    const file = input.files?.[0];
    input.value = '';
    if (!file || this.isAvatarUpdating()) return;

    const allowedTypes = ['image/png', 'image/jpeg', 'image/webp'];
    if (!allowedTypes.includes(file.type) || file.size > 5_000_000) {
      this.#showAvatarError(
        this.translations.translate('profile.chooseAPngJpegOrWebpImageUpTo'),
      );
      return;
    }

    this.isAvatarUpdating.set(true);
    this.#profileService
      .uploadAvatar(file)
      .pipe(
        finalize(() => this.isAvatarUpdating.set(false)),
        takeUntilDestroyed(this.#destroyRef),
      )
      .subscribe({
        next: ({ avatarUrl }) => {
          this.#currentAccountStore.updateProfile({ avatarUrl });
          this.#toastService.show(SuccessToastComponent, {
            message: this.translations.translate('profile.avatarUpdated'),
          });
        },
        error: () =>
          this.#showAvatarError(
            this.translations.translate('profile.couldNotUploadAvatar'),
          ),
      });
  }

  async removeAvatar() {
    if (!this.summary().avatarUrl || this.isAvatarUpdating()) return;

    const confirmed = await firstValueFrom(
      this.#modalService.show<boolean>(ConfirmationModalComponent, {
        title: this.translations.translate('profile.removeAvatar'),
        subtitle: this.translations.translate(
          'profile.yourProfileWillShowTheDefaultImageAgain',
        ),
        agreeBtnText: this.translations.translate('profile.removeAvatar2'),
        rejectBtnText: this.translations.translate('profile.cancel'),
      }),
    );
    if (!confirmed) return;

    this.isAvatarUpdating.set(true);
    this.#profileService
      .removeAvatar()
      .pipe(
        finalize(() => this.isAvatarUpdating.set(false)),
        takeUntilDestroyed(this.#destroyRef),
      )
      .subscribe({
        next: () => {
          this.#currentAccountStore.updateProfile({ avatarUrl: null });
          this.#toastService.show(SuccessToastComponent, {
            message: this.translations.translate('profile.avatarRemoved'),
          });
        },
        error: () =>
          this.#showAvatarError(
            this.translations.translate('profile.couldNotRemoveAvatar'),
          ),
      });
  }

  #showAvatarError(message: string) {
    this.#toastService.show(ErrorToastComponent, { message });
  }
}
