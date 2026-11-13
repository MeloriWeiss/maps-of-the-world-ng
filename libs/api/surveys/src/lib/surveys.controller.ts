import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { OptionalJwtAccessGuard } from '@wm/api/auth';
import type { OptionalAccessRequest } from '@wm/api/auth';
import type { Response } from 'express';
import { SurveysService } from './services/surveys.service';
import { SurveyIdentityService } from './services/survey-identity.service';
import { SurveySubmissionDto } from './dto/surveys.dto';

/** Публичная выдача доступных форм и отправка. Чужие ответы здесь никогда не читаются. */
@Controller('surveys')
@ApiTags('Surveys')
@UseGuards(OptionalJwtAccessGuard)
export class SurveysController {
  constructor(
    private readonly surveys: SurveysService,
    private readonly identity: SurveyIdentityService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'List active unanswered surveys available to the current visitor',
  })
  available(
    @Req() request: OptionalAccessRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    response.setHeader('Cache-Control', 'private, no-store');
    return this.surveys.available(
      this.identity.identify(request, response, request.user?.userId),
    );
  }

  @Post(':id/responses')
  @ApiOperation({
    summary: 'Submit one response per browser and authenticated account',
  })
  submit(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SurveySubmissionDto,
    @Req() request: OptionalAccessRequest,
  ) {
    return this.surveys.submit(
      id,
      dto,
      this.identity.identify(request, undefined, request.user?.userId),
    );
  }
}
