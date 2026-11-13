import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { SURVEY_LIMITS, SURVEY_QUESTION_TYPES } from '@wm/shared/surveys';
import type { SurveyQuestionType } from '@wm/shared/surveys';

export class SurveyOptionDto {
  @IsUUID() id!: string;
  @IsString() @MaxLength(SURVEY_LIMITS.option) label!: string;
}
export class SurveyQuestionDto {
  @IsUUID() id!: string;
  @IsString() @MaxLength(SURVEY_LIMITS.title) title!: string;
  @IsIn(SURVEY_QUESTION_TYPES) type!: SurveyQuestionType;
  @IsBoolean() required!: boolean;
  @IsArray()
  @ArrayMaxSize(SURVEY_LIMITS.options)
  @ValidateNested({ each: true })
  @Type(() => SurveyOptionDto)
  options!: SurveyOptionDto[];
}
/** Принимает полную форму черновика; структуру после публикации менять нельзя. */
export class SurveyDraftDto {
  @IsString() @MaxLength(SURVEY_LIMITS.title) title!: string;
  @IsString() @MaxLength(SURVEY_LIMITS.description) description!: string;
  @IsString() @MaxLength(SURVEY_LIMITS.description) thankYou!: string;
  @IsBoolean() authenticatedOnly!: boolean;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(SURVEY_LIMITS.questions)
  @ValidateNested({ each: true })
  @Type(() => SurveyQuestionDto)
  questions!: SurveyQuestionDto[];
}
export class SurveyActivationDto {
  @IsBoolean() active!: boolean;
}
export class SurveyAnswerDto {
  @IsUUID() questionId!: string;
  @IsArray()
  @ArrayMaxSize(SURVEY_LIMITS.options)
  @ArrayUnique()
  @IsString({ each: true })
  @MaxLength(SURVEY_LIMITS.longText, { each: true })
  values!: string[];
}
export class SurveySubmissionDto {
  @IsArray()
  @ArrayMaxSize(SURVEY_LIMITS.questions)
  @ValidateNested({ each: true })
  @Type(() => SurveyAnswerDto)
  answers!: SurveyAnswerDto[];
}
/** Фильтры ответа и статистики. Даты ограничивают время отправки, включительно. */
export class SurveyQueryDto {
  @IsOptional() @IsString() @MaxLength(200) search?: string;
  @IsOptional() @IsIn(['all', 'draft', 'active', 'inactive']) status?: string;
  @IsOptional() @IsIn(['all', 'guest', 'authenticated']) audience?: string;
  @IsOptional() @IsISO8601() from?: string;
  @IsOptional() @IsISO8601() to?: string;
  @IsOptional() @IsUUID() questionId?: string;
  @IsOptional() @IsUUID() optionId?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100000) page = 1;
}
