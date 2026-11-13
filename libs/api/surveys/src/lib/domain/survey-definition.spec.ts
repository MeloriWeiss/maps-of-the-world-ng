import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { SurveyDefinition } from './survey-definition';
import { SurveyDraftDto, SurveySubmissionDto } from '../dto/surveys.dto';
import type { SurveyDraft, SurveyQuestion } from '@wm/shared/surveys';

const question: SurveyQuestion = {
  id: 'efdb3500-feb8-4f09-9eb5-34bd0b549ab8',
  title: 'Ваш выбор',
  type: 'single',
  required: true,
  options: [
    { id: '98f0091c-2761-49ae-bf93-c7ef4fb42683', label: 'Первый' },
    { id: '7401e1bc-2931-43cb-b8f9-62b92736f911', label: 'Второй' },
  ],
};
const draft: SurveyDraft = {
  title: 'Первое впечатление',
  description: '',
  thankYou: '',
  authenticatedOnly: false,
  questions: [question],
};

describe('SurveyDefinition', () => {
  it('accepts supported choices and rejects arbitrary or multiple single-choice values', () => {
    const definition = SurveyDefinition.draft(draft);
    expect(
      definition.answers([
        { questionId: question.id, values: [question.options[0].id] },
      ]),
    ).toEqual([{ questionId: question.id, values: [question.options[0].id] }]);
    expect(() =>
      definition.answers([{ questionId: question.id, values: ['unknown'] }]),
    ).toThrow(BadRequestException);
    expect(() =>
      definition.answers([
        { questionId: question.id, values: question.options.map((o) => o.id) },
      ]),
    ).toThrow(BadRequestException);
  });
  it('rejects missing required, unknown and duplicated answers', () => {
    const definition = SurveyDefinition.draft(draft);
    expect(() => definition.answers([])).toThrow(BadRequestException);
    expect(() =>
      definition.answers([{ questionId: 'unknown', values: [] }]),
    ).toThrow(BadRequestException);
    const answer = {
      questionId: question.id,
      values: [question.options[0].id],
    };
    expect(() => definition.answers([answer, answer])).toThrow(
      BadRequestException,
    );
  });
  it('permits skipped optional text and enforces rating and text limits', () => {
    const optional = new SurveyDefinition([
      { ...question, type: 'text', required: false, options: [] },
    ]);
    expect(optional.answers([])[0].values).toEqual([]);
    expect(
      optional.answers([{ questionId: question.id, values: ['  привет  '] }])[0]
        .values,
    ).toEqual(['привет']);
    expect(() =>
      optional.answers([
        { questionId: question.id, values: ['x'.repeat(301)] },
      ]),
    ).toThrow();
    const rating = new SurveyDefinition([
      { ...question, type: 'rating', options: [] },
    ]);
    expect(() =>
      rating.answers([{ questionId: question.id, values: ['6'] }]),
    ).toThrow();
  });
  it('rejects duplicate IDs and empty choice labels', () => {
    expect(() =>
      SurveyDefinition.draft({ ...draft, questions: [question, question] }),
    ).toThrow();
    expect(() =>
      SurveyDefinition.draft({
        ...draft,
        questions: [{ ...question, options: [] }],
      }),
    ).toThrow();
  });
  it('validates nested DTOs and rejects oversized submissions', () => {
    expect(validateSync(plainToInstance(SurveyDraftDto, draft))).toHaveLength(
      0,
    );
    expect(
      validateSync(plainToInstance(SurveyDraftDto, { ...draft, questions: [] }))
        .length,
    ).toBeGreaterThan(0);
    expect(
      validateSync(
        plainToInstance(SurveySubmissionDto, {
          answers: [{ questionId: question.id, values: ['x'.repeat(2001)] }],
        }),
      ).length,
    ).toBeGreaterThan(0);
  });
});
