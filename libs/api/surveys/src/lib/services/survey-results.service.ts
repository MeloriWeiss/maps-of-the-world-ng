import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaMainService } from '@wm/api/database-main';
import { SURVEY_LIMITS } from '@wm/shared/surveys';
import type { SurveyStats } from '@wm/shared/surveys';
import type { SurveyQueryDto } from '../dto/surveys.dto';
import { surveyResponseWhere } from '../utils/survey-response-where';
import { surveyQuestions } from '../utils/survey-json';

/** Отдаёт только административные проекции; идентификатор браузера не раскрывается. */
@Injectable()
export class SurveyResultsService {
  constructor(private readonly prisma: PrismaMainService) {}

  async responses(id: string, query: SurveyQueryDto) {
    await this.#questions(id);
    const where = surveyResponseWhere(id, query);
    const page = query.page ?? 1;
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.surveyResponse.findMany({
        where,
        skip: (page - 1) * SURVEY_LIMITS.pageSize,
        take: SURVEY_LIMITS.pageSize,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: {
          id: true,
          userId: true,
          createdAt: true,
          user: { select: { username: true } },
          answers: { select: { questionId: true, values: true } },
        },
      }),
      this.prisma.surveyResponse.count({ where }),
    ]);
    return {
      items: rows.map(({ user, ...row }) => ({
        ...row,
        username: user?.username ?? null,
      })),
      total,
      page,
      pageSize: SURVEY_LIMITS.pageSize,
    };
  }

  async statistics(id: string, query: SurveyQueryDto): Promise<SurveyStats> {
    const questions = await this.#questions(id);
    const where = surveyResponseWhere(id, query);
    const distributionIds = questions
      .filter((q) => !['text', 'long-text'].includes(q.type))
      .map((q) => q.id);

    // Отдельное создание запросов сохраняет точный вывод типов groupBy:
    // контекст массива $transaction не должен расширять аргументы агрегации.
    const answeredQuery = this.prisma.surveyAnswer.groupBy({
      by: ['questionId'],
      where: { response: where, values: { isEmpty: false } },
      _count: { _all: true },
    });
    const distributionQuery = this.prisma.surveyAnswer.groupBy({
      by: ['questionId', 'values'],
      where: {
        response: where,
        questionId: { in: distributionIds },
        values: { isEmpty: false },
      },
      _count: { _all: true },
    });

    const [total, guests, answered, groups] = await this.prisma.$transaction(
      [
        this.prisma.surveyResponse.count({ where }),
        this.prisma.surveyResponse.count({
          where: { AND: [where, { userId: null }] },
        }),
        answeredQuery,
        distributionQuery,
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    return {
      total,
      guests,
      authenticated: total - guests,
      questions: questions.map((q) => {
        const counts = new Map<string, number>();
        for (const group of groups.filter((group) => group.questionId === q.id))
          for (const value of group.values)
            counts.set(value, (counts.get(value) ?? 0) + group._count._all);
        return {
          questionId: q.id,
          answered:
            answered.find((item) => item.questionId === q.id)?._count._all ?? 0,
          options: [...counts].map(([value, count]) => ({ value, count })),
        };
      }),
    };
  }

  async #questions(id: string) {
    const survey = await this.prisma.survey.findUnique({
      where: { id },
      select: { questions: true },
    });
    if (!survey) throw new NotFoundException('Опросник не найден.');
    return surveyQuestions(survey.questions);
  }
}
