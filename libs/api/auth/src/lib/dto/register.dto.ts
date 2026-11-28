import {
  IsDefined,
  Equals,
  IsBoolean,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { authConfig } from '@wm/shared/auth';
import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { CONSENT_LIMITS } from '@wm/shared/legal';

/** Проверяет данные нового аккаунта. */
export class RegisterDto {
  @ApiProperty({
    description:
      'Явное согласие на обработку ПД; допускается только boolean true',
    type: Boolean,
    enum: [true],
  })
  @Transform(
    ({ obj }: { obj: unknown }) =>
      typeof obj === 'object' &&
      obj !== null &&
      'personalDataConsent' in obj &&
      obj.personalDataConsent === true,
    { toClassOnly: true },
  )
  @IsDefined({ message: authConfig.personalDataConsent.required.message })
  @IsBoolean({ message: authConfig.personalDataConsent.required.message })
  @Equals(true, { message: authConfig.personalDataConsent.required.message })
  personalDataConsent!: boolean;

  @ApiProperty({
    description: 'Версия текста, с которым ознакомился пользователь',
    example: '2026-12-01.1',
  })
  @IsDefined({ message: authConfig.personalDataConsent.version.message })
  @IsString()
  @MinLength(1, { message: authConfig.personalDataConsent.version.message })
  @MaxLength(CONSENT_LIMITS.versionLength)
  personalDataConsentVersion!: string;

  @ApiProperty({
    description:
      'Принятая при регистрации редакция пользовательского соглашения',
  })
  @IsDefined()
  @IsString()
  @MinLength(1)
  @MaxLength(CONSENT_LIMITS.versionLength)
  termsVersion!: string;

  @ApiProperty()
  @IsDefined({ message: authConfig.email.required.message })
  @IsString()
  @Matches(authConfig.email.correct.pattern, {
    message: authConfig.email.correct.message,
  })
  @MaxLength(authConfig.email.maxLength.value, {
    message: authConfig.email.maxLength.message,
  })
  email!: string;

  @ApiProperty()
  @IsDefined({ message: authConfig.username.required.message })
  @IsString()
  @MinLength(authConfig.username.minLength.value, {
    message: authConfig.username.minLength.message,
  })
  @MaxLength(authConfig.username.maxLength.value, {
    message: authConfig.username.maxLength.message,
  })
  username!: string;

  @ApiProperty()
  @IsDefined({ message: authConfig.password.required.message })
  @IsString()
  @Matches(authConfig.password.hasUppercase.pattern, {
    message: authConfig.password.hasUppercase.message,
  })
  @MinLength(authConfig.password.minLength.value, {
    message: authConfig.password.minLength.message,
  })
  @MaxLength(authConfig.password.maxLength.value, {
    message: authConfig.password.maxLength.message,
  })
  password!: string;
}
