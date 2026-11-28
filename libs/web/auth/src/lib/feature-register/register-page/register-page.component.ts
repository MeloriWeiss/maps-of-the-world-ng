import {
  TranslationsDirective,
  TranslatePipe,
  I18nService,
} from '@wm/web/shared';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import {
  FormInputComponent,
  LabeledFormFieldWrapperComponent,
} from '@wm/web/common-ui';
import { LabeledCheckboxComponent } from '@wm/web/common-ui';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  FormControl,
  FormGroup,
  FormsModule,
  ReactiveFormsModule,
} from '@angular/forms';
import { AuthService, RegisterData } from '@wm/web/data-access/auth';
import {
  validateEmail,
  validatePassword,
  validateUsername,
  validatePersonalDataConsent,
} from '../../validators';
import { authConfig } from '@wm/shared/auth';
import { RegistrationDocumentsStore } from '@wm/web/data-access/auth';
import { firstValueFrom, tap } from 'rxjs';
import { authReturnUrl } from '../../auth/auth-return-url';

/** Содержит форму регистрации аккаунта и обработку её результата. */
@Component({
  host: { '[attr.lang]': 'uiLanguage()' },
  selector: 'wm-signup-page',
  imports: [
    TranslationsDirective,
    TranslatePipe,
    FormInputComponent,
    LabeledCheckboxComponent,
    LabeledFormFieldWrapperComponent,
    RouterLink,
    FormsModule,
    ReactiveFormsModule,
  ],
  templateUrl: './register-page.component.html',
  styleUrl: './register-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [RegistrationDocumentsStore],
})
export class RegisterPageComponent {
  readonly consentDocument = inject(RegistrationDocumentsStore);
  readonly uiLanguage = inject(I18nService).language;
  #router = inject(Router);
  readonly #route = inject(ActivatedRoute);
  #authService = inject(AuthService);

  authConfig = authConfig;

  registerForm = new FormGroup({
    personalDataConsent: new FormControl(false, {
      nonNullable: true,
      validators: [validatePersonalDataConsent],
    }),
    username: new FormControl('', {
      nonNullable: true,
      validators: [validateUsername],
    }),
    email: new FormControl('', {
      nonNullable: true,
      validators: [validateEmail],
    }),
    password: new FormControl('', {
      nonNullable: true,
      validators: [validatePassword],
    }),
  });

  constructor() {
    this.consentDocument.load();
  }

  register() {
    this.registerForm.markAllAsTouched();
    this.registerForm.updateValueAndValidity();

    const consent = this.consentDocument.data();
    const terms = this.consentDocument.terms();
    if (!this.registerForm.valid || !consent || !terms) return;

    const formValue = this.registerForm.value;

    const data: RegisterData = {
      username: formValue.username ?? '',
      email: formValue.email ?? '',
      password: formValue.password ?? '',
      personalDataConsent: formValue.personalDataConsent === true,
      personalDataConsentVersion: consent.version,
      termsVersion: terms.version,
    };

    firstValueFrom(
      this.#authService.register(data).pipe(
        tap((res) => {
          if (!res) return;

          this.#router
            .navigateByUrl(
              authReturnUrl(
                this.#route.snapshot.queryParamMap.get('returnUrl'),
              ),
            )
            .then();
        }),
      ),
    ).then();
  }
}
