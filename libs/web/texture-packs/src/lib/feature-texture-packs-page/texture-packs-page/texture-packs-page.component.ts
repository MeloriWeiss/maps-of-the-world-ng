import { TEXTURE_PACKS_TRANSLATIONS } from '../../i18n/texture-packs-translations';
import {
  TranslationsDirective,
  TranslatePipe,
  I18nService,
  provideComponentTranslations,
} from '@wm/web/shared';
import type { TexturePackList } from './texture-packs-page.component.types';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import {
  TexturePacksService,
  TexturePackView,
} from '@wm/web/data-access/texture-packs';
import { finalize } from 'rxjs';
import { EmptyStateComponent } from '@wm/web/common-ui';
import { TexturePackPreviewSliderComponent } from '../../texture-pack-preview-slider/texture-pack-preview-slider.component';
import { RouterLink } from '@angular/router';

/** Страница списка наборов текстур текущего пользователя. */
@Component({
  providers: [provideComponentTranslations(TEXTURE_PACKS_TRANSLATIONS)],
  host: { '[attr.lang]': 'uiLanguage()' },
  selector: 'wm-texture-packs-page',
  imports: [
    TranslationsDirective,
    TranslatePipe,
    ReactiveFormsModule,
    EmptyStateComponent,
    TexturePackPreviewSliderComponent,
    RouterLink,
  ],
  templateUrl: './texture-packs-page.component.html',
  styleUrl: './texture-packs-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TexturePacksPageComponent {
  readonly uiLanguage = inject(I18nService).language;
  #texturePacksService = inject(TexturePacksService);
  #cdr = inject(ChangeDetectorRef);
  #destroyRef = inject(DestroyRef);

  packs = signal<TexturePackView[]>([]);
  isLoading = signal(true);
  isCreating = signal(false);
  publishingPackId = signal<string | null>(null);
  errorMessage = signal<string | null>(null);
  embedded = input(false);
  activeList = signal<TexturePackList>('drafts');
  draftPacks = computed(() => this.packs().filter((pack) => !pack.isPublished));
  publishedPacks = computed(() =>
    this.packs().filter((pack) => pack.isPublished),
  );
  visiblePacks = computed(() =>
    this.activeList() === 'drafts' ? this.draftPacks() : this.publishedPacks(),
  );

  createForm = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(120)],
    }),
    description: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(500)],
    }),
  });

  constructor() {
    this.loadPacks();
  }

  /** Загружает оба списка и обновляет представление при завершении запроса. */
  loadPacks() {
    this.isLoading.set(true);
    this.errorMessage.set(null);
    this.#texturePacksService
      .listMine()
      .pipe(
        finalize(() => {
          this.isLoading.set(false);
          this.#cdr.markForCheck();
        }),
        takeUntilDestroyed(this.#destroyRef),
      )
      .subscribe({
        next: (packs) => this.packs.set(packs),
        error: () => {
          this.errorMessage.set('texture-packs.couldNotLoadTexturePacks');
        },
      });
  }

  createPack() {
    if (this.createForm.invalid || this.isCreating()) {
      this.createForm.markAllAsTouched();
      return;
    }

    const { name, description } = this.createForm.getRawValue();
    this.isCreating.set(true);
    this.errorMessage.set(null);
    this.#texturePacksService
      .create({
        name: name.trim(),
        description: description.trim() || undefined,
      })
      .pipe(finalize(() => this.isCreating.set(false)))
      .subscribe({
        next: () => {
          this.createForm.reset();
          this.activeList.set('drafts');
          this.loadPacks();
        },
        error: () => {
          this.errorMessage.set('texture-packs.couldNotCreateTexturePack');
        },
      });
  }

  togglePublication(pack: TexturePackView) {
    if (this.publishingPackId()) return;
    this.publishingPackId.set(pack.id);
    this.errorMessage.set(null);
    this.#texturePacksService
      .updatePublication(pack.id, !pack.isPublished)
      .pipe(finalize(() => this.publishingPackId.set(null)))
      .subscribe({
        next: () => {
          this.activeList.set(pack.isPublished ? 'drafts' : 'published');
          this.loadPacks();
        },
        error: () => {
          this.errorMessage.set(
            pack.isPublished
              ? 'texture-packs.couldNotUnpublishTexturePack'
              : 'texture-packs.addAtLeastOneTextureBeforePublishing',
          );
        },
      });
  }

  selectList(list: TexturePackList) {
    this.activeList.set(list);
  }
}
