import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsDefined } from 'class-validator';

/** Принимает только исходное boolean-значение, исключая неявное преобразование строк. */
export class ConsentDecisionDto {
  @ApiProperty({
    description: 'true — согласие; false — отказ от предложенной редакции',
  })
  @Transform(
    ({ obj }: { obj: unknown }) => {
      if (typeof obj !== 'object' || obj === null || !('accepted' in obj))
        return undefined;
      return typeof obj.accepted === 'boolean' ? obj.accepted : undefined;
    },
    { toClassOnly: true },
  )
  @IsDefined()
  @IsBoolean()
  accepted!: boolean;
}
