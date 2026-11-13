/** Хеш браузерного идентификатора никогда не включается в публичный ответ API. */
export interface SurveyIdentity {
  browserKey: string;
  userId?: number;
}
