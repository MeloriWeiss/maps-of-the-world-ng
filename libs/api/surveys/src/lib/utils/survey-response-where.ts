import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@wm/api/database-main';
import type { SurveyQueryDto } from '../dto/surveys.dto';

/** Общий Prisma-фильтр для ответов и статистики; SQL вручную не формируется. */
export function surveyResponseWhere(
  surveyId: string,
  query: SurveyQueryDto,
): Prisma.SurveyResponseWhereInput {
  if (query.from && query.to && new Date(query.from) > new Date(query.to))
    throw new BadRequestException(
      'Начало периода должно быть раньше окончания.',
    );
  if (query.optionId && !query.questionId)
    throw new BadRequestException('Выберите вопрос для фильтра по варианту.');
  const search = query.search?.trim();
  return {
    surveyId,
    ...(query.from || query.to
      ? {
          createdAt: {
            ...(query.from ? { gte: new Date(query.from) } : {}),
            ...(query.to ? { lte: new Date(query.to) } : {}),
          },
        }
      : {}),
    ...(query.audience === 'guest' ? { userId: null } : {}),
    ...(query.audience === 'authenticated' ? { userId: { not: null } } : {}),
    ...(search
      ? {
          OR: [
            { user: { username: { contains: search, mode: 'insensitive' } } },
            {
              answers: {
                some: { text: { contains: search, mode: 'insensitive' } },
              },
            },
          ],
        }
      : {}),
    ...(query.questionId
      ? {
          answers: {
            some: {
              questionId: query.questionId,
              values: query.optionId
                ? { has: query.optionId }
                : { isEmpty: false },
            },
          },
        }
      : {}),
  };
}
