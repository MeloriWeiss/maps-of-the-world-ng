import { ApiProperty } from '@nestjs/swagger';
import { IsInt, Min } from 'class-validator';

/** Меняет только указатель текущей редакции, сохраняя архив и подтверждения пользователей. */
export class RestoreDocumentPublicationDto {
  @ApiProperty({ description: 'Текущая редакция, видимая администратору' })
  @IsInt()
  @Min(1)
  baseVersionId!: number;

  @ApiProperty({ description: 'Архивная редакция того же документа' })
  @IsInt()
  @Min(1)
  documentVersionId!: number;
}
