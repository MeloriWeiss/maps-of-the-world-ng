import { Module } from '@nestjs/common';
import { AuthService } from './services';
import { AuthController } from './controllers';
import { ConfigModule } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { DatabaseMainModule } from '@wm/api/database-main';
import {
  JwtAccessGuard,
  JwtAccessStrategy,
  JwtRefreshGuard,
  OptionalJwtAccessGuard,
  JwtRefreshStrategy,
  jwtStrategies,
} from './jwt';
import { PassportModule } from '@nestjs/passport';
import { RolesGuard } from './roles';
import { RegistrationConsentsService } from './services/registration-consents.service';
import { ConsentDocumentsService } from './services/consent-documents.service';
import { ConsentDocumentsController } from './controllers/consent-documents.controller';

/** Подключает аутентификацию, стратегии токенов и защиту API. */
@Module({
  imports: [
    DatabaseMainModule,
    ConfigModule,
    PassportModule.register({ defaultStrategy: jwtStrategies.access.name }),
    JwtModule.register({}),
  ],
  controllers: [AuthController, ConsentDocumentsController],
  providers: [
    AuthService,
    RegistrationConsentsService,
    ConsentDocumentsService,
    JwtAccessStrategy,
    JwtRefreshStrategy,
    JwtAccessGuard,
    JwtRefreshGuard,
    OptionalJwtAccessGuard,
    RolesGuard,
  ],
  exports: [
    ConsentDocumentsService,
    PassportModule,
    JwtAccessGuard,
    JwtRefreshGuard,
    OptionalJwtAccessGuard,
    RolesGuard,
  ],
})
export class ApiAuthModule {}
