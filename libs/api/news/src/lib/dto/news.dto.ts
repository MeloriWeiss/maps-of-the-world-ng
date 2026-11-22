import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Max,
  Min,
  MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { NEWS_LIMITS, NEWS_SLUG_PATTERN } from '@wm/shared/news';

/** Полный проверяемый текст; trim применяется до проверки непустых полей. */
export class NewsDraftDto {
  @ApiProperty({ maxLength: NEWS_LIMITS.title })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(1)
  @MaxLength(NEWS_LIMITS.title)
  title!: string;

  @ApiProperty({
    description: 'Постоянный адрес; после публикации неизменяем.',
  })
  @IsString()
  @Matches(NEWS_SLUG_PATTERN)
  @MaxLength(NEWS_LIMITS.slug)
  slug!: string;

  @ApiProperty({ maxLength: NEWS_LIMITS.summary })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(1)
  @MaxLength(NEWS_LIMITS.summary)
  summary!: string;

  @ApiProperty({ maxLength: NEWS_LIMITS.body })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(1)
  @MaxLength(NEWS_LIMITS.body)
  body!: string;
}

/** Публичная лента не принимает административные фильтры. */
export class NewsPageDto {
  @ApiPropertyOptional({ minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(NEWS_LIMITS.maxPage)
  page = 1;
}

/** Фильтры списка управления. */
export class AdminNewsQueryDto extends NewsPageDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(NEWS_LIMITS.title)
  search?: string;

  @ApiPropertyOptional({ enum: ['all', 'draft', 'active', 'inactive'] })
  @IsOptional()
  @IsIn(['all', 'draft', 'active', 'inactive'])
  status?: 'all' | 'draft' | 'active' | 'inactive';
}

/** Публикация и снятие с публикации сохраняют текст и накопленные открытия. */
export class NewsAvailabilityDto {
  @ApiProperty()
  @IsBoolean()
  active!: boolean;
}
