import { ValidatorFn } from '@angular/forms';
import { authConfig } from '@wm/shared/auth';

/** Разрешает регистрацию только после явного выбора согласия; тексты принадлежат конфигурации. */
export const validatePersonalDataConsent: ValidatorFn = (control) => {
  if (control.value === true) return null;

  const config = authConfig.personalDataConsent;

  return {
    [config.errorName]: config.required,
  };
};
