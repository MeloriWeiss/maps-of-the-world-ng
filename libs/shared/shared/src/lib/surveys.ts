/** Ограничения конструктора и отправляемых ответов, общие для клиента и API. */
export const SURVEY_LIMITS = {
  questions: 30,
  options: 20,
  title: 200,
  description: 2000,
  option: 200,
  shortText: 300,
  longText: 2000,
  pageSize: 20,
} as const;

/** Поддерживаемые элементы формы. Оценка использует фиксированную шкалу 1–5. */
export const SURVEY_QUESTION_TYPES = [
  'single',
  'multiple',
  'select',
  'text',
  'long-text',
  'rating',
] as const;
export const SURVEY_RATING_VALUES: readonly string[] = [
  '1',
  '2',
  '3',
  '4',
  '5',
];
export type SurveyQuestionType = (typeof SURVEY_QUESTION_TYPES)[number];

export interface SurveyOption {
  id: string;
  label: string;
}
export interface SurveyQuestion {
  id: string;
  title: string;
  type: SurveyQuestionType;
  required: boolean;
  options: SurveyOption[];
}
export interface SurveyDraft {
  title: string;
  description: string;
  thankYou: string;
  authenticatedOnly: boolean;
  questions: SurveyQuestion[];
}
export interface AvailableSurvey extends SurveyDraft {
  id: string;
}
export interface Survey extends SurveyDraft {
  id: string;
  active: boolean;
  publishedAt: string | null;
  createdAt: string;
  responsesCount: number;
}
export interface SurveyAnswer {
  questionId: string;
  values: string[];
}
export interface SurveyResponse {
  id: string;
  createdAt: string;
  userId: number | null;
  username: string | null;
  answers: SurveyAnswer[];
}
export interface SurveyPage<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
export interface SurveyFilters {
  search?: string;
  status?: string;
  audience?: string;
  from?: string;
  to?: string;
  page?: number;
  questionId?: string;
  optionId?: string;
}
export interface SurveyQuestionStats {
  questionId: string;
  answered: number;
  options: { value: string; count: number }[];
}
export interface SurveyStats {
  total: number;
  authenticated: number;
  guests: number;
  questions: SurveyQuestionStats[];
}

/** Распознаёт JSON без приведения типов; используется при чтении сохранённой формы. */
export function isSurveyQuestion(value: unknown): value is SurveyQuestion {
  if (!value || typeof value !== 'object') return false;
  return (
    'id' in value &&
    typeof value.id === 'string' &&
    'title' in value &&
    typeof value.title === 'string' &&
    'type' in value &&
    SURVEY_QUESTION_TYPES.some((type) => type === value.type) &&
    'required' in value &&
    typeof value.required === 'boolean' &&
    'options' in value &&
    Array.isArray(value.options) &&
    value.options.every(
      (option: unknown) =>
        !!option &&
        typeof option === 'object' &&
        'id' in option &&
        typeof option.id === 'string' &&
        'label' in option &&
        typeof option.label === 'string',
    )
  );
}
