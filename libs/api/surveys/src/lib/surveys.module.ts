import { Module } from '@nestjs/common';
import { ApiAuthModule } from '@wm/api/auth';
import { DatabaseMainModule } from '@wm/api/database-main';
import { SurveysController } from './surveys.controller';
import { AdminSurveysController } from './admin-surveys.controller';
import { SurveysService } from './services/surveys.service';
import { SurveyIdentityService } from './services/survey-identity.service';
import { SurveyResultsService } from './services/survey-results.service';

/** Изолированный серверный модуль опросников без зависимостей от остальных фич. */
@Module({
  imports: [ApiAuthModule, DatabaseMainModule],
  controllers: [SurveysController, AdminSurveysController],
  providers: [SurveysService, SurveyIdentityService, SurveyResultsService],
})
export class SurveysModule {}
