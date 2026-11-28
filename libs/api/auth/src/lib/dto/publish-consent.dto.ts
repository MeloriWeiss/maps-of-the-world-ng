import { ApiProperty } from '@nestjs/swagger';
import {
  IsInt,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { CONSENT_LIMITS } from '@wm/shared/legal';

/** Проверяет новую неизменяемую редакцию, публикуемую супер-администратором. */
export class PublishConsentDto {
  @ApiProperty({
    description:
      'ID текущей редакции для защиты от параллельной публикации; 0 для первой',
  })
  @IsInt()
  @Min(0)
  baseVersionId!: number;

  @ApiProperty({ example: '2026-12-01.1' })
  @IsString()
  @Matches(CONSENT_LIMITS.versionPattern)
  version!: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(CONSENT_LIMITS.titleLength)
  title!: string;

  @ApiProperty({ description: 'Полный текст редакции без HTML' })
  @IsString()
  @MinLength(1)
  @MaxLength(CONSENT_LIMITS.bodyLength)
  body!: string;
}
