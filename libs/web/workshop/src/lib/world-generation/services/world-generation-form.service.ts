import { computed, inject, Injectable, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, Validators } from '@angular/forms';
import { map } from 'rxjs';
import {
  WorldGenerationConfig,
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
import type { HasChanges } from '@wm/web/shared';

/** Владеет черновиком формы и локальным каталогом; не обращается к открытой сцене. */
@Injectable()
export class WorldGenerationFormService implements HasChanges {
  readonly catalog = inject(WorkshopTexturesService);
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
    textures: this.#builder.control<WorldGenerationConfig['textures']>(
      this.#defaults.textures,
      {
        validators: (control: AbstractControl<unknown>) =>
          this.#validateTextures(control),
      },
    ),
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
  readonly config = computed<WorldGenerationConfig>(() => ({
    version: this.#defaults.version,
    algorithmVersion: this.#defaults.algorithmVersion,
    ...this.#values(),
  }));
  readonly selectedRole = signal(WORLD_TEXTURE_ROLES[0]);
  readonly pickerOpen = signal(false);
  readonly valid = computed(() => this.#status() === 'VALID');
  readonly geography = computed(() =>
    this.valid() ? generateWorldGeography(this.config()) : null,
  );
  readonly packOptions = computed(() =>
    this.catalog.packs().map((pack) => ({ value: pack.id, label: pack.name })),
  );
  readonly assignments = computed(() =>
    WORLD_TEXTURE_ROLES.map((definition) => {
      const texture = this.config().textures[definition.role];
      return {
        ...definition,
        texture,
        url: texture
          ? `/api/textures/${encodeURIComponent(texture.textureId)}/file`
          : null,
      };
    }),
  );

  /**
   * Восстанавливает настройки для новой генерации, не изменяя сохранённый рецепт.
   * Старые рецепты переводит на текущий алгоритм и предлагает мировую ширину;
   * явно настроенные размеры рецептов текущей версии сохраняет.
   */
  initialize(config: WorldGenerationConfig | null) {
    const initial = config ?? this.#defaults;
    const width =
      initial.algorithmVersion === 1
        ? Math.max(initial.width, this.#defaults.width)
        : initial.width;

    this.settingsForm.reset({
      seed: initial.seed,
      width,
      landPercent: initial.landPercent,
      continents: initial.continents,
      forestPercent: initial.forestPercent,
      textures: structuredClone(initial.textures),
    });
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

  /** Назначает изображение и начальный масштаб; пропорции штампа сохраняются. */
  selectTexture(texture: WorkshopTexture) {
    const { role, defaultScale } = this.selectedRole();
    this.#setTextures({
      ...this.settingsForm.controls.textures.value,
      [role]: {
        textureId: texture.id,
        name: texture.name,
        scale: defaultScale,
        aspectRatio:
          texture.width && texture.height ? texture.height / texture.width : 1,
      },
    });
    this.pickerOpen.set(false);
  }

  /** Оставляет географию назначения с условным оформлением вместо изображения. */
  clearTexture(role: WorldTextureRole) {
    const textures = { ...this.settingsForm.controls.textures.value };
    delete textures[role];
    this.#setTextures(textures);
  }

  /** Масштаб поверхности безразмерный, ширина штампа — в координатах мира. */
  setScale(role: WorldTextureRole, value: string) {
    const textures = this.settingsForm.controls.textures.value;
    const texture = textures[role];
    if (!texture) return;
    this.#setTextures({
      ...textures,
      [role]: { ...texture, scale: Number(value) },
    });
  }

  /** Новый seed меняет географию, сохраняя назначения изображений. */
  randomizeSeed() {
    this.settingsForm.controls.seed.setValue(crypto.randomUUID().slice(0, 8));
    this.settingsForm.controls.seed.markAsDirty();
  }

  /** Выбор изображения кнопкой тоже является пользовательским изменением формы. */
  #setTextures(textures: WorldGenerationConfig['textures']) {
    this.settingsForm.controls.textures.setValue(textures);
    this.settingsForm.controls.textures.markAsDirty();
  }
}
