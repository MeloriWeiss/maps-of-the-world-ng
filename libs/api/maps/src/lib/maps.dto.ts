import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  Max,
  Min,
  ValidateBy,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { isWorldGenerationConfig } from '@wm/shared/workshop';
import type { WorldGenerationConfig } from '@wm/shared/workshop';
import { Type } from 'class-transformer';

/** Проверяет параметры поиска и пагинации каталога карт. */
export class MapCatalogQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  pageSize = 9;
}

/** Проверяет поля карты, передаваемые при создании или обновлении. */
export class SaveMapDto {
  @ApiPropertyOptional({
    description: 'Версионированный рецепт генерации мира',
    type: Object,
  })
  @IsOptional()
  @ValidateBy({
    name: 'worldGenerationConfig',
    validator: {
      validate: (value: unknown) => isWorldGenerationConfig(value),
      defaultMessage: () => 'Некорректные настройки генерации мира',
    },
  })
  generationConfig?: WorldGenerationConfig;

  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsString()
  body?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}

/** При создании копии проверяет идентификатор карты-источника. */
export class CreateMapDto extends SaveMapDto {
  @ApiPropertyOptional({ description: 'ID исходной карты для создания копии' })
  @IsOptional()
  @IsInt()
  @Min(1)
  sourceMapId?: number;
}

/** Проверяет новое состояние публикации карты. */
export class UpdateMapPublicationDto {
  @IsBoolean()
  isPublished!: boolean;
}

/** Сохраняет настройку копирования карты другими пользователями. */
export class UpdateMapSettingsDto {
  @IsBoolean()
  allowCopy!: boolean;
}
