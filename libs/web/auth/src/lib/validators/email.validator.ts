import { AbstractControl, ValidatorFn } from '@angular/forms';
import { authConfig } from '@wm/shared/auth';

const emailConfig = authConfig.email;

/** Проверяет введённый адрес электронной почты. */
export const validateEmail: ValidatorFn = (control: AbstractControl) => {
  if (!control.value) {
    return {
      [emailConfig.errorName]: {
        message: emailConfig.required.message,
        messageKey: 'common.validation.email.required',
      },
    };
  }
  if (!authConfig.email.correct.pattern.test(control.value)) {
    return {
      [emailConfig.errorName]: {
        message: emailConfig.correct.message,
        messageKey: 'common.validation.email.correct',
      },
    };
  }
  if (control.value.length > emailConfig.maxLength.value) {
    return {
      [emailConfig.errorName]: {
        message: emailConfig.maxLength.message,
        messageKey: 'common.validation.email.maxLength',
      },
    };
  }
  return null;
};
