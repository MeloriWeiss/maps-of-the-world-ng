import type { USER_PREFERENCE_THEMES } from '../consts/user-preferences.config';

/** Идентификатор одной из поддерживаемых тем. */
export type ThemeId = (typeof USER_PREFERENCE_THEMES)[number]['id'];
