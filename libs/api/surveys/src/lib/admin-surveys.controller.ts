import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAccessGuard, Roles, RolesGuard } from '@wm/api/auth';
import { UserRole } from '@wm/shared/users';
import {
  SurveyActivationDto,
  SurveyDraftDto,
  SurveyQueryDto,
} from './dto/surveys.dto';
import { SurveysService } from './services/surveys.service';
import { SurveyResultsService } from './services/survey-results.service';

/** Управление опросами и результатами доступно только администраторам. */
@Controller('admin/surveys')
@ApiTags('Admin surveys')
@UseGuards(JwtAccessGuard, RolesGuard)
@Roles(UserRole.admin, UserRole.superAdmin)
export class AdminSurveysController {
  constructor(
    private readonly surveys: SurveysService,
    private readonly results: SurveyResultsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List surveys with title and status filters' })
  list(@Query() query: SurveyQueryDto) {
    return this.surveys.list(query);
  }

  @Post()
  @ApiOperation({ summary: 'Create an editable survey draft' })
  create(@Body() dto: SurveyDraftDto) {
    return this.surveys.create(dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Read survey definition and response count' })
  details(@Param('id', ParseUUIDPipe) id: string) {
    return this.surveys.details(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update an unpublished survey draft' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SurveyDraftDto) {
    return this.surveys.update(id, dto);
  }

  @Patch(':id/availability')
  @ApiOperation({
    summary:
      'Enable or disable a survey; first publication freezes its definition',
  })
  activate(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SurveyActivationDto,
  ) {
    return this.surveys.activate(id, dto.active);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Permanently delete a survey and its responses' })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.surveys.remove(id);
  }

  @Get(':id/responses')
  @ApiOperation({
    summary: 'Read paginated survey responses with date and audience filters',
  })
  responses(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: SurveyQueryDto,
  ) {
    return this.results.responses(id, query);
  }

  @Get(':id/statistics')
  @ApiOperation({ summary: 'Read filtered question and audience aggregates' })
  statistics(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: SurveyQueryDto,
  ) {
    return this.results.statistics(id, query);
  }
}
