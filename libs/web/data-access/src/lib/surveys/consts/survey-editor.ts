import type { SurveyDraft, SurveyQuestionType } from '@wm/shared/surveys';

/** Пустая форма не является опубликованным опросом. */
export function emptySurvey(): SurveyDraft {
  return {
    title: '',
    description: '',
    thankYou: '',
    authenticatedOnly: false,
    questions: [],
  };
}
export const SURVEY_TYPE_OPTIONS: {
  value: SurveyQuestionType;
  label: string;
  choices: boolean;
}[] = [
  { value: 'single', label: 'surveys.type.single', choices: true },
  { value: 'multiple', label: 'surveys.type.multiple', choices: true },
  { value: 'select', label: 'surveys.type.select', choices: true },
  { value: 'text', label: 'surveys.type.text', choices: false },
  { value: 'long-text', label: 'surveys.type.longText', choices: false },
  { value: 'rating', label: 'surveys.type.rating', choices: false },
];
