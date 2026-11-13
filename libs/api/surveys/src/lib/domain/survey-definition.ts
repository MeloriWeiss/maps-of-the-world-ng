import { BadRequestException } from '@nestjs/common';
import { SURVEY_LIMITS, SURVEY_RATING_VALUES } from '@wm/shared/surveys';
import type {
  SurveyAnswer,
  SurveyDraft,
  SurveyQuestion,
  SurveyQuestionType,
} from '@wm/shared/surveys';

interface AnswerPolicy {
  choices: boolean;
  validate(question: SurveyQuestion, values: string[]): boolean;
}
const choicePolicy: AnswerPolicy = {
  choices: true,
  validate: (q, values) =>
    values.length <= 1 &&
    values.every((value) => q.options.some((option) => option.id === value)),
};
const policies: Record<SurveyQuestionType, AnswerPolicy> = {
  single: choicePolicy,
  select: choicePolicy,
  multiple: {
    choices: true,
    validate: (q, values) =>
      values.every((value) => q.options.some((option) => option.id === value)),
  },
  text: {
    choices: false,
    validate: (_, values) =>
      values.length <= 1 &&
      values.every((value) => value.length <= SURVEY_LIMITS.shortText),
  },
  'long-text': {
    choices: false,
    validate: (_, values) =>
      values.length <= 1 &&
      values.every((value) => value.length <= SURVEY_LIMITS.longText),
  },
  rating: {
    choices: false,
    validate: (_, values) =>
      values.length <= 1 &&
      values.every((value) => SURVEY_RATING_VALUES.includes(value)),
  },
};

/** Инварианты определения опроса и ответов. HTTP и сохранение остаются вне сущности. */
export class SurveyDefinition {
  constructor(readonly questions: SurveyQuestion[]) {}

  static draft(draft: SurveyDraft) {
    if (!draft.title.trim())
      throw new BadRequestException('Укажите название опросника.');
    if (
      new Set(draft.questions.map((q) => q.id)).size !== draft.questions.length
    )
      throw new BadRequestException(
        'Идентификаторы вопросов должны быть уникальны.',
      );
    for (const question of draft.questions) {
      const policy = policies[question.type];
      if (!question.title.trim())
        throw new BadRequestException('Заполните текст каждого вопроса.');
      if (!policy.choices && question.options.length)
        throw new BadRequestException(
          'Для этого типа вопроса варианты не предусмотрены.',
        );
      if (
        policy.choices &&
        (question.options.length < 2 ||
          question.options.some((o) => !o.label.trim()))
      )
        throw new BadRequestException(
          'Добавьте минимум два непустых варианта ответа.',
        );
      if (
        new Set(question.options.map((o) => o.id)).size !==
        question.options.length
      )
        throw new BadRequestException(
          'Варианты ответа должны иметь уникальные идентификаторы.',
        );
    }
    return new SurveyDefinition(draft.questions);
  }

  /** Возвращает нормализованные ответы в порядке вопросов; неизвестные и дубли отклоняются. */
  answers(answers: SurveyAnswer[]) {
    const byId = new Map(
      answers.map((answer) => [answer.questionId, answer.values]),
    );
    if (
      byId.size !== answers.length ||
      answers.some(
        (answer) => !this.questions.some((q) => q.id === answer.questionId),
      )
    )
      throw new BadRequestException(
        'Ответы содержат неизвестные или повторяющиеся вопросы.',
      );
    return this.questions.map((question) => {
      const values = (byId.get(question.id) ?? [])
        .map((value) => value.trim())
        .filter(Boolean);
      if (
        new Set(values).size !== values.length ||
        (question.required && !values.length) ||
        !policies[question.type].validate(question, values)
      )
        throw new BadRequestException(`Проверьте ответ: ${question.title}`);
      return { questionId: question.id, values };
    });
  }
}
