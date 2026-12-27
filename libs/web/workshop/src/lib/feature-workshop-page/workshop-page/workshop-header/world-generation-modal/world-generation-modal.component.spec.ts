import { TestBed } from '@angular/core/testing';
import { ModalService } from '@wm/web/common-ui';
import { of, Subject } from 'rxjs';
import type { WorldGenerationConfig } from '@wm/shared/workshop';
import { deserialize, serialize } from 'node:v8';
import { WorldGenerationFormService } from '../../../../world-generation/services/world-generation-form.service';
import { WorldGenerationModalComponent } from './world-generation-modal.component';

describe('Подтверждение замены генерации', () => {
  const originalClone = Object.getOwnPropertyDescriptor(
    globalThis,
    'structuredClone',
  );
  beforeAll(() =>
    Object.defineProperty(globalThis, 'structuredClone', {
      configurable: true,
      value: (value: unknown): unknown => deserialize(serialize(value)),
    }),
  );
  afterAll(() => {
    if (originalClone)
      Object.defineProperty(globalThis, 'structuredClone', originalClone);
    else Reflect.deleteProperty(globalThis, 'structuredClone');
  });
  function setup(replacesContent: boolean) {
    const config: WorldGenerationConfig = {
      version: 2,
      algorithmVersion: 3,
      seed: 'test',
      width: 96000,
      landPercent: 35,
      continents: 5,
      forestPercent: 40,
      forestDensity: 250,
      mountainDensity: 250,
      textures: {},
    };
    const form = {
      valid: jest.fn(() => true),
      restoringTextures: jest.fn(() => false),
      rememberTextures: jest.fn(),
      config: jest.fn(() => config),
      settingsForm: { markAllAsTouched: jest.fn() },
    };
    const modal = { show: jest.fn(() => of(false)), close: jest.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: WorldGenerationFormService, useValue: form },
        { provide: ModalService, useValue: modal },
      ],
    });
    const component = TestBed.runInInjectionContext(
      () => new WorldGenerationModalComponent(),
    );
    jest.spyOn(component, 'replacesContent').mockReturnValue(replacesContent);
    const applied = jest.fn();
    component.closed.subscribe(applied);
    return { component, config, form, modal, applied };
  }

  it('отмена подтверждения оставляет форму открытой и не запускает замену', async () => {
    const { component, modal, applied } = setup(true);
    await component.apply();
    expect(modal.show).toHaveBeenCalledTimes(1);
    expect(applied).not.toHaveBeenCalled();
    expect(modal.close).not.toHaveBeenCalled();
    expect(component.confirming()).toBe(false);
  });

  it('пустая карта не требует подтверждения удаления', async () => {
    const { component, config, modal, applied } = setup(false);
    await component.apply();
    expect(modal.show).not.toHaveBeenCalled();
    expect(applied).toHaveBeenCalledWith(config);
    expect(modal.close).toHaveBeenCalledWith(component);
  });

  it('повторное нажатие во время подтверждения не создаёт второй диалог', async () => {
    const { component, modal, applied } = setup(true);
    const confirmation = new Subject<boolean>();
    modal.show.mockReturnValue(confirmation);
    const pending = component.apply();
    await component.apply();
    expect(modal.show).toHaveBeenCalledTimes(1);
    expect(applied).not.toHaveBeenCalled();
    confirmation.next(true);
    await pending;
    expect(applied).toHaveBeenCalledTimes(1);
  });

  it('невалидные настройки не вызывают подтверждение или генерацию', async () => {
    const { component, form, modal, applied } = setup(true);
    form.valid.mockReturnValue(false);
    await component.apply();
    expect(modal.show).not.toHaveBeenCalled();
    expect(applied).not.toHaveBeenCalled();
    expect(form.settingsForm.markAllAsTouched).toHaveBeenCalled();
  });
});
