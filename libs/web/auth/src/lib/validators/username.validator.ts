import { AbstractControl, ValidatorFn } from '@angular/forms';
import { authConfig } from '@wm/shared/auth';

const usernameConfig = authConfig.username;

/** Проверяет имя пользователя по правилам формы. */
export const validateUsername: ValidatorFn = (control: AbstractControl) => {
  if (!control.value) {
    return {
      [usernameConfig.errorName]: {
        message: usernameConfig.required.message,
        messageKey: 'common.validation.username.required',
      },
    };
  }
  if (control.value.length < usernameConfig.minLength.value) {
    return {
      [usernameConfig.errorName]: {
        message: usernameConfig.minLength.message,
        messageKey: 'common.validation.username.minLength',
      },
    };
  }
  if (control.value.length > usernameConfig.maxLength.value) {
    return {
      [usernameConfig.errorName]: {
        message: usernameConfig.maxLength.message,
        messageKey: 'common.validation.username.maxLength',
      },
    };
  }
  return null;
};
