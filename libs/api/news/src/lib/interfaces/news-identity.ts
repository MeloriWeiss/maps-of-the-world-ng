/** Хеш аккаунта либо случайной cookie. Исходные значения не сохраняются в просмотрах. */
export interface NewsIdentity {
  viewerKey: string;
  authenticated: boolean;
}
