/** Поля, необходимые для создания аккаунта. */
export interface RegisterData {
  username: string;
  email: string;
  password: string;
  personalDataConsent: boolean;
  personalDataConsentVersion: string;
  termsVersion: string;
}
