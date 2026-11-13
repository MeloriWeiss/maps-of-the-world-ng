import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, PrismaMainService } from '@wm/api/database-main';
import { SURVEY_LIMITS } from '@wm/shared/surveys';
import type {
  SurveyDraftDto,
  SurveyQueryDto,
  SurveySubmissionDto,
} from '../dto/surveys.dto';
import type { SurveyIdentity } from '../interfaces/survey-identity';
import { SurveyDefinition } from '../domain/survey-definition';
import { surveyTransaction } from '../utils/survey-transaction';
import { surveyQuestions } from '../utils/survey-json';

/** Координирует жизненный цикл опросов; Serializable-транзакции согласуют публикацию и ответы. */
@Injectable()
export class SurveysService {
  constructor(private readonly prisma: PrismaMainService) {}

  async available(identity: SurveyIdentity) {
    const surveys = await this.prisma.survey.findMany({
      where: {
        active: true,
        ...(identity.userId ? {} : { authenticatedOnly: false }),
        responses: {
          none: {
            OR: [
              { browserKey: identity.browserKey },
              ...(identity.userId ? [{ userId: identity.userId }] : []),
            ],
          },
        },
      },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        title: true,
        description: true,
        thankYou: true,
        questions: true,
        authenticatedOnly: true,
      },
    });
    return surveys.map((survey) => ({
      ...survey,
      questions: surveyQuestions(survey.questions),
    }));
  }

  async list(query: SurveyQueryDto) {
    const where: Prisma.SurveyWhereInput = {
      ...(query.search?.trim()
        ? { title: { contains: query.search.trim(), mode: 'insensitive' } }
        : {}),
      ...(query.status === 'draft' ? { publishedAt: null } : {}),
      ...(query.status === 'active' ? { active: true } : {}),
      ...(query.status === 'inactive'
        ? { active: false, publishedAt: { not: null } }
        : {}),
    };
    const page = query.page ?? 1;
    const [items, total] = await this.prisma.$transaction([
      this.prisma.survey.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * SURVEY_LIMITS.pageSize,
        take: SURVEY_LIMITS.pageSize,
        include: { _count: { select: { responses: true } } },
      }),
      this.prisma.survey.count({ where }),
    ]);
    return {
      items: items.map(({ _count, ...item }) => ({
        ...item,
        questions: surveyQuestions(item.questions),
        responsesCount: _count.responses,
      })),
      total,
      page,
      pageSize: SURVEY_LIMITS.pageSize,
    };
  }

  async details(id: string) {
    const survey = await this.prisma.survey.findUnique({
      where: { id },
      include: { _count: { select: { responses: true } } },
    });
    if (!survey) throw new NotFoundException('Опросник не найден.');
    const { _count, ...item } = survey;
    return {
      ...item,
      questions: surveyQuestions(item.questions),
      responsesCount: _count.responses,
    };
  }

  async create(draft: SurveyDraftDto) {
    SurveyDefinition.draft(draft);
    return this.prisma.survey.create({ data: this.#draftData(draft) });
  }

  async update(id: string, draft: SurveyDraftDto) {
    SurveyDefinition.draft(draft);
    return surveyTransaction(this.prisma, async (tx) => {
      const survey = await this.#find(tx, id);
      if (survey.publishedAt)
        throw new ConflictException(
          'После публикации опросник нельзя редактировать.',
        );
      return tx.survey.update({ where: { id }, data: this.#draftData(draft) });
    });
  }

  async activate(id: string, active: boolean) {
    return surveyTransaction(this.prisma, async (tx) => {
      const survey = await this.#find(tx, id);
      return tx.survey.update({
        where: { id },
        data: {
          active,
          publishedAt: active
            ? (survey.publishedAt ?? new Date())
            : survey.publishedAt,
        },
      });
    });
  }

  /** Удаляет только явно выбранный опрос; каскад БД удаляет принадлежащие ему ответы. */
  async remove(id: string) {
    await surveyTransaction(this.prisma, async (tx) => {
      await this.#find(tx, id);
      await tx.survey.delete({ where: { id } });
    });
    return { success: true };
  }

  async submit(id: string, dto: SurveySubmissionDto, identity: SurveyIdentity) {
    try {
      return await surveyTransaction(this.prisma, async (tx) => {
        const survey = await this.#find(tx, id);
        if (!survey.active || (survey.authenticatedOnly && !identity.userId))
          throw new NotFoundException('Опрос сейчас недоступен.');
        const existing = await tx.surveyResponse.findFirst({
          where: {
            surveyId: id,
            OR: [
              { browserKey: identity.browserKey },
              ...(identity.userId ? [{ userId: identity.userId }] : []),
            ],
          },
        });
        if (existing) throw new ConflictException('Вы уже прошли этот опрос.');
        const answers = new SurveyDefinition(
          surveyQuestions(survey.questions),
        ).answers(dto.answers);
        await tx.surveyResponse.create({
          data: {
            surveyId: id,
            browserKey: identity.browserKey,
            userId: identity.userId,
            answers: {
              create: answers.map((a) => ({
                questionId: a.questionId,
                values: a.values,
                text: a.values.join(' '),
              })),
            },
          },
        });
        return { thankYou: survey.thankYou };
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      )
        throw new ConflictException('Вы уже прошли этот опрос.');
      throw error;
    }
  }

  #draftData(draft: SurveyDraftDto) {
    return {
      title: draft.title.trim(),
      description: draft.description.trim(),
      thankYou: draft.thankYou.trim(),
      authenticatedOnly: draft.authenticatedOnly,
      questions: draft.questions.map((q) => ({
        id: q.id,
        title: q.title.trim(),
        type: q.type,
        required: q.required,
        options: q.options.map((o) => ({ id: o.id, label: o.label.trim() })),
      })),
    };
  }

  async #find(tx: Prisma.TransactionClient, id: string) {
    const survey = await tx.survey.findUnique({ where: { id } });
    if (!survey) throw new NotFoundException('Опросник не найден.');
    return survey;
  }
}
