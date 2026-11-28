import 'reflect-metadata';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { RegisterDto } from './register.dto';
import { ConsentDecisionDto } from './consent-decision.dto';

describe('согласие при регистрации через HTTP', () => {
  const pipe = new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
    transformOptions: { enableImplicitConversion: true },
  });
  const payload = {
    email: 'consent@example.com',
    username: 'consent-user',
    password: 'Password1',
    personalDataConsent: true,
    personalDataConsentVersion: 'test-version-1',
    termsVersion: 'terms-1',
  };
  const metadata = { type: 'body', metatype: RegisterDto } satisfies Parameters<
    ValidationPipe['transform']
  >[1];

  it('принимает boolean true и актуальную версию', async () => {
    await expect(pipe.transform(payload, metadata)).resolves.toMatchObject({
      personalDataConsent: true,
      personalDataConsentVersion: 'test-version-1',
    });
  });

  it('требует номер принимаемого пользовательского соглашения', async () => {
    await expect(
      pipe.transform({ ...payload, termsVersion: undefined }, metadata),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it.each([undefined, null, false, 'false', 'true', 0, 1])(
    'отклоняет отсутствие согласия или подмену типа: %p',
    async (personalDataConsent) => {
      await expect(
        pipe.transform({ ...payload, personalDataConsent }, metadata),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );

  it.each([undefined, ''])(
    'отклоняет отсутствующую или пустую версию: %p',
    async (personalDataConsentVersion) => {
      await expect(
        pipe.transform({ ...payload, personalDataConsentVersion }, metadata),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );

  it.each([true, false])(
    'принимает явное решение по новой редакции: %p',
    async (accepted) => {
      await expect(
        pipe.transform(
          { accepted },
          { type: 'body', metatype: ConsentDecisionDto },
        ),
      ).resolves.toMatchObject({ accepted });
    },
  );

  it.each([undefined, 'false', 'true', 0, 1])(
    'не преобразует подменённый тип решения: %p',
    async (accepted) => {
      await expect(
        pipe.transform(
          { accepted },
          { type: 'body', metatype: ConsentDecisionDto },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );
});
