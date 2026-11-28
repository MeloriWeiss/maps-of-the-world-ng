import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import { isLegalDocumentKey } from '@wm/shared/legal';
import type { LegalDocumentKey } from '@wm/shared/legal';

/** Ограничивает документный ресурс известными ключами и не допускает произвольных публикаций. */
@Injectable()
export class LegalDocumentKeyPipe
  implements PipeTransform<string, LegalDocumentKey>
{
  transform(value: string): LegalDocumentKey {
    if (!isLegalDocumentKey(value))
      throw new BadRequestException('Неизвестный тип документа');
    return value;
  }
}
