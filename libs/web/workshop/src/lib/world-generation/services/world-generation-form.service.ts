import {
  computed,
  DestroyRef,
  inject,
  Injectable,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, Validators } from '@angular/forms';
import { finalize, map } from 'rxjs';
import {
  WorldGenerationConfig,
  MultiTextureWorldGenerationConfig,
  WorldTextureRole,
  isWorldGenerationConfig,
  worldGenerationLimits,
} from '@wm/shared/workshop';
import { WorkshopTexturesService } from '../../services/workshop-textures.service';
import { WorkshopTexture } from '../../interfaces/workshop-textures';
import {
  WORLD_TEXTURE_ROLES,
  createWorldGenerationConfig,
} from '../consts/world-generation';
import { generateWorldGeography } from '../utils/world-geography';
import {
  normalizeWorldGenerationConfig,
  sameWorldGeographySettings,
} from '../utils/world-generation-config';
import type { HasChanges } from '@wm/web/shared';
import { WorldGenerationTexturePreferencesService } from './world-generation-texture-preferences.service';

/** Владеет черновиком формы и локальным каталогом; не обращается к открытой сцене. */
@Injectable()
export class WorldGenerationFormService implements HasChanges {
  readonly catalog = inject(WorkshopTexturesService);
  readonly #texturePreferences = inject(
    WorldGenerationTexturePreferencesService,
  );
  readonly #destroyRef = inject(DestroyRef);
  readonly #restoringTextures = signal(false);
  readonly restoringTextures = this.#restoringTextures.asReadonly();
  #defaults = createWorldGenerationConfig();
  #builder = inject(FormBuilder).nonNullable;
  readonly settingsForm = this.#builder.group({
    seed: this.#builder.control(this.#defaults.seed, {
      validators: [
        Validators.required,
        Validators.pattern(/\S/),
        Validators.maxLength(worldGenerationLimits.seedMaxLength),
      ],
    }),
    width: this.#numberControl(
      this.#defaults.width,
      worldGenerationLimits.width,
    ),
    landPercent: this.#numberControl(
      this.#defaults.landPercent,
      worldGenerationLimits.landPercent,
    ),
    continents: this.#numberControl(
      this.#defaults.continents,
      worldGenerationLimits.continents,
    ),
    forestPercent: this.#numberControl(
      this.#defaults.forestPercent,
      worldGenerationLimits.forestPercent,
    ),
    forestDensity: this.#numberControl(
      this.#defaults.forestDensity,
      worldGenerationLimits.densityPercent,
    ),
    mountainDensity: this.#numberControl(
      this.#defaults.mountainDensity,
      worldGenerationLimits.densityPercent,
    ),
    textures: this.#builder.control<
      MultiTextureWorldGenerationConfig['textures']
    >(this.#defaults.textures, {
      validators: (control: AbstractControl<unknown>) =>
        this.#validateTextures(control),
    }),
  });
  #status = toSignal(this.settingsForm.statusChanges, {
    initialValue: this.settingsForm.status,
  });
  #values = toSignal(
    this.settingsForm.valueChanges.pipe(
      map(() => this.settingsForm.getRawValue()),
    ),
    { initialValue: this.settingsForm.getRawValue() },
  );
  readonly config = computed<MultiTextureWorldGenerationConfig>(() => ({
    version: this.#defaults.version,
    algorithmVersion: this.#defaults.algorithmVersion,
    ...this.#values(),
  }));
  readonly selectedRole = signal(WORLD_TEXTURE_ROLES[0]);
  readonly pickerOpen = signal(false);
  readonly valid = computed(() => this.#status() === 'VALID');
  readonly #geographyConfig = computed(
    () => ({ ...this.config(), textures: {} }),
    {
      equal: sameWorldGeographySettings,
    },
  );
  readonly geography = computed(() =>
    this.valid() ? generateWorldGeography(this.#geographyConfig()) : null,
  );
  readonly packOptions = computed(() =>
    this.catalog.packs().map((pack) => ({ value: pack.id, label: pack.name })),
  );
  readonly assignments = computed(() =>
    WORLD_TEXTURE_ROLES.map((definition) => ({
      ...definition,
      variants: (this.config().textures[definition.role] ?? []).map(
        (texture) => ({
          ...texture,
          url: `/api/textures/${encodeURIComponent(texture.textureId)}/file`,
        }),
      ),
    })),
  );
  readonly selectedTextureIds = computed(
    () =>
      new Set(
        (this.config().textures[this.selectedRole().role] ?? []).map(
          (texture) => texture.textureId,
        ),
      ),
  );
  readonly variantLimitReached = computed(
    () =>
      this.selectedTextureIds().size >= worldGenerationLimits.textureVariants,
  );
  readonly pickerTextures = computed(() =>
    this.catalog.textures().map((texture) => {
      const selected = this.selectedTextureIds().has(texture.id);
      return {
        ...texture,
        selected,
        disabled:
          this.catalog.loading() || (!selected && this.variantLimitReached()),
      };
    }),
  );

  /**
   * Восстанавливает настройки для новой генерации, не изменяя сохранённый рецепт.
   * Старые рецепты переводит на текущий алгоритм и предлагает мировую ширину;
   * явно настроенные размеры рецептов текущей версии сохраняет.
   */
  initialize(config: WorldGenerationConfig | null) {
    this.settingsForm.reset(
      normalizeWorldGenerationConfig(config ?? this.#defaults, this.#defaults),
    );
    if (config) return;

    const remembered = this.#texturePreferences.restore();
    if (!remembered) return;

    this.#restoringTextures.set(true);
    remembered
      .pipe(
        takeUntilDestroyed(this.#destroyRef),
        finalize(() => this.#restoringTextures.set(false)),
      )
      .subscribe((textures) => {
        const control = this.settingsForm.controls.textures;
        if (control.pristine) control.setValue(textures);
      });
  }

  /** Запоминает назначения формы только после подтверждённого запуска генерации. */
  rememberTextures(textures: MultiTextureWorldGenerationConfig['textures']) {
    this.#texturePreferences.save(textures);
  }

  /** Angular Forms владеет признаком изменений; сравнение значений не требуется. */
  hasChanges() {
    return this.settingsForm.dirty;
  }

  /** Обязательное целое значение: пустое поле проверяет required, диапазон — min/max. */
  #numberControl(value: number, limits: { min: number; max: number }) {
    return this.#builder.control(value, {
      validators: [
        Validators.required,
        Validators.min(limits.min),
        Validators.max(limits.max),
        Validators.pattern(/^\d+$/),
      ],
    });
  }

  /** Назначения необязательны, но выбранные изображения должны соответствовать контракту рецепта. */
  #validateTextures(control: AbstractControl<unknown>) {
    return isWorldGenerationConfig({
      ...this.#defaults,
      textures: control.value,
    })
      ? null
      : { textureAssignments: true };
  }

  /** Открывает каталог нужного вида, не меняя выбор текстур в боковой панели редактора. */
  openPicker(role: WorldTextureRole) {
    const definition = WORLD_TEXTURE_ROLES.find((item) => item.role === role);
    if (!definition) return;
    this.selectedRole.set(definition);
    this.pickerOpen.set(true);
    this.catalog.load(definition.kind);
  }

  /** Добавляет или снимает выбор, сохраняя открытым каталог для набора нескольких вариантов. */
  selectTexture(texture: WorkshopTexture) {
    const { role, defaultScale } = this.selectedRole();
    const textures = this.settingsForm.controls.textures.value;
    const variants = textures[role] ?? [];
    if (variants.some((item) => item.textureId === texture.id)) {
      this.clearTexture(role, texture.id);
      return;
    }
    if (variants.length >= worldGenerationLimits.textureVariants) return;
    this.#setTextures({
      ...textures,
      [role]: [
        ...variants,
        {
          textureId: texture.id,
          name: texture.name,
          scale: defaultScale,
          aspectRatio:
            texture.width && texture.height
              ? texture.height / texture.width
              : 1,
        },
      ],
    });
  }

  /** Удаляет конкретный вариант; остальные изображения назначения остаются выбранными. */
  clearTexture(role: WorldTextureRole, textureId: string) {
    const textures = this.settingsForm.controls.textures.value;
    const remaining = (textures[role] ?? []).filter(
      (texture) => texture.textureId !== textureId,
    );
    this.#setTextures({ ...textures, [role]: remaining });
  }

  /** Масштаб и пропорции каждого варианта задаются независимо от остальных изображений. */
  setScale(role: WorldTextureRole, textureId: string, value: string) {
    const textures = this.settingsForm.controls.textures.value;
    this.#setTextures({
      ...textures,
      [role]: (textures[role] ?? []).map((texture) =>
        texture.textureId === textureId
          ? { ...texture, scale: Number(value) }
          : texture,
      ),
    });
  }

  /** Новый seed меняет географию, сохраняя назначения изображений. */
  randomizeSeed() {
    this.settingsForm.controls.seed.setValue(crypto.randomUUID().slice(0, 8));
    this.settingsForm.controls.seed.markAsDirty();
  }

  /** Выбор изображения кнопкой тоже является пользовательским изменением формы. */
  #setTextures(textures: MultiTextureWorldGenerationConfig['textures']) {
    this.settingsForm.controls.textures.setValue(textures);
    this.settingsForm.controls.textures.markAsDirty();
  }
}
