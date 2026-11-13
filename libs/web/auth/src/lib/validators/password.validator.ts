import { AbstractControl, ValidatorFn } from '@angular/forms';
import { authConfig } from '@wm/shared/auth';

const passwordConfig = authConfig.password;

/** Проверяет пароль по правилам формы регистрации. */
export const validatePassword: ValidatorFn = (control: AbstractControl) => {
  if (!control.value) {
    return {
      [passwordConfig.errorName]: {
        message: passwordConfig.required.message,
        messageKey: 'common.validation.password.required',
      },
    };
  }
  if (control.value.length < passwordConfig.minLength.value) {
    return {
      [passwordConfig.errorName]: {
        message: passwordConfig.minLength.message,
        messageKey: 'common.validation.password.minLength',
      },
    };
  }
  if (!passwordConfig.hasUppercase.pattern.test(control.value)) {
    return {
      [passwordConfig.errorName]: {
        message: passwordConfig.hasUppercase.message,
        messageKey: 'common.validation.password.hasUppercase',
      },
    };
  }
  if (control.value.length > passwordConfig.maxLength.value) {
    return {
      [passwordConfig.errorName]: {
        message: passwordConfig.maxLength.message,
        messageKey: 'common.validation.password.maxLength',
      },
    };
  }
  return null;
};
