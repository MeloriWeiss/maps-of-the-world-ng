import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { LegalDocumentKey } from '@wm/shared/legal';
import { LegalDocumentKeyPipe } from '../pipes/legal-document-key.pipe';
import { RestoreDocumentPublicationDto } from '../dto/restore-document-publication.dto';
import { UserRole } from '@wm/shared/users';
import { JwtAccessGuard } from '../jwt';
import { Roles, RolesGuard } from '../roles';
import type { AccessRequest } from '../interfaces';
import { ConsentDocumentsService } from '../services/consent-documents.service';
import { PublishConsentDto } from '../dto/publish-consent.dto';
import { ConsentDecisionDto } from '../dto/consent-decision.dto';

/** HTTP-ресурс документа: публичное чтение, решения владельца аккаунта и публикация по роли. */
@ApiTags('Consent documents')
@Controller('consent-documents/:documentKey')
export class ConsentDocumentsController {
  constructor(private readonly documents: ConsentDocumentsService) {}

  @Get()
  @ApiOperation({ summary: 'Прочитать текущую редакцию документа' })
  @ApiOkResponse({
    description: 'Полный опубликованный текст, версия и контрольный хеш',
  })
  current(@Param('documentKey', LegalDocumentKeyPipe) key: LegalDocumentKey) {
    return this.documents.getCurrent(key);
  }

  @Get('versions')
  @UseGuards(JwtAccessGuard, RolesGuard)
  @Roles(UserRole.admin, UserRole.superAdmin)
  @ApiOperation({ summary: 'Просмотреть историю редакций в админке' })
  @ApiOkResponse({ description: 'Последние 50 редакций' })
  @ApiForbiddenResponse({ description: 'Требуется роль администратора' })
  versions(@Param('documentKey', LegalDocumentKeyPipe) key: LegalDocumentKey) {
    return this.documents.list(key);
  }

  @Get('versions/:id')
  @ApiOperation({ summary: 'Прочитать конкретную неизменяемую редакцию' })
  @ApiOkResponse({ description: 'Архивный текст редакции' })
  version(
    @Param('id', ParseIntPipe) id: number,
    @Param('documentKey', LegalDocumentKeyPipe) key: LegalDocumentKey,
  ) {
    return this.documents.getVersion(id, key);
  }

  @Post('versions')
  @UseGuards(JwtAccessGuard, RolesGuard)
  @Roles(UserRole.superAdmin)
  @ApiOperation({ summary: 'Опубликовать новую редакцию документа' })
  @ApiCreatedResponse({ description: 'Новая редакция опубликована' })
  @ApiBadRequestResponse({ description: 'Некорректный текст или номер версии' })
  @ApiConflictResponse({
    description: 'Номер занят или текущая редакция уже изменилась',
  })
  @ApiForbiddenResponse({
    description: 'Публикация доступна только супер-администратору',
  })
  publish(
    @Req() req: AccessRequest,
    @Body() draft: PublishConsentDto,
    @Param('documentKey', LegalDocumentKeyPipe) key: LegalDocumentKey,
  ) {
    return this.documents.publish(req.user.userId, draft, key);
  }

  @Post('versions/:id/decisions')
  @UseGuards(JwtAccessGuard)
  @ApiOperation({
    summary:
      'Принять предложенную редакцию или отказаться без ограничения доступа',
  })
  @ApiCreatedResponse({
    description: 'Решение сохранено для текущего пользователя',
  })
  @ApiBadRequestResponse({ description: 'Решение должно быть boolean' })
  @ApiConflictResponse({ description: 'Предложена устаревшая редакция' })
  decide(
    @Req() req: AccessRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() decision: ConsentDecisionDto,
    @Param('documentKey', LegalDocumentKeyPipe) key: LegalDocumentKey,
  ) {
    return this.documents.decide(req.user.userId, id, decision.accepted, key);
  }
  @Put('publication')
  @UseGuards(JwtAccessGuard, RolesGuard)
  @Roles(UserRole.superAdmin)
  @ApiOperation({
    summary: 'Сделать архивную редакцию текущей без удаления истории',
  })
  @ApiOkResponse({
    description: 'Текущая публикация переключена, подтверждения сохранены',
  })
  @ApiConflictResponse({
    description: 'Текущая публикация изменилась параллельно',
  })
  @ApiForbiddenResponse({ description: 'Доступно только супер-администратору' })
  restore(
    @Req() req: AccessRequest,
    @Body() dto: RestoreDocumentPublicationDto,
    @Param('documentKey', LegalDocumentKeyPipe) key: LegalDocumentKey,
  ) {
    return this.documents.restore(req.user.userId, dto, key);
  }
}
