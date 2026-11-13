import { InternalServerErrorException } from '@nestjs/common';
import { isSurveyQuestion } from '@wm/shared/surveys';

/** Проверяет контракт хранимого JSON перед передачей в доменную модель. */
export function surveyQuestions(value: unknown) {
  if (!Array.isArray(value) || !value.every(isSurveyQuestion))
    throw new InternalServerErrorException('Некорректное определение опроса.');
  return value;
}
