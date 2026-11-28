import { BadRequestException } from '@nestjs/common';
import { LegalDocumentKeyPipe } from './legal-document-key.pipe';

describe('тип юридического документа', () => {
  const pipe = new LegalDocumentKeyPipe();
  it.each(['personal-data-processing', 'terms-of-use'])(
    'разрешает известный ресурс %s',
    (key) => {
      expect(pipe.transform(key)).toBe(key);
    },
  );
  it('не допускает неизвестный вид документа', () => {
    expect(() => pipe.transform('arbitrary')).toThrow(BadRequestException);
  });
});
