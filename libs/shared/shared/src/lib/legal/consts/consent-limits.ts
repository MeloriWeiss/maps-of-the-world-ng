/** Общие ограничения редактора и HTTP-контракта опубликованных согласий. */
export const CONSENT_LIMITS = {
  versionLength: 64,
  titleLength: 200,
  bodyLength: 50000,
  historySize: 50,
  versionPattern: /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/,
} as const;
