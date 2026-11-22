import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { OptionalJwtAccessGuard } from '@wm/api/auth';
import type { OptionalAccessRequest } from '@wm/api/auth';
import type { Response } from 'express';
import { NewsPageDto } from './dto/news.dto';
import { NewsService } from './services/news.service';
import { NewsIdentityService } from './services/news-identity.service';

/** Публичная лента: прочитанные новости не скрываются, черновики не раскрываются. */
@Controller('news')
@ApiTags('News')
@UseGuards(OptionalJwtAccessGuard)
export class NewsController {
  constructor(
    private readonly news: NewsService,
    private readonly identity: NewsIdentityService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'List published news, including previously read articles',
  })
  list(
    @Query() query: NewsPageDto,
    @Req() request: OptionalAccessRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    response.setHeader('Cache-Control', 'private, no-store');
    return this.news.list(
      query,
      this.identity.identify(request, response, request.user?.userId),
    );
  }

  @Get(':slug')
  @ApiOperation({
    summary: 'Read the full published article without registering a view',
  })
  article(
    @Param('slug') slug: string,
    @Req() request: OptionalAccessRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    response.setHeader('Cache-Control', 'private, no-store');
    return this.news.article(
      slug,
      this.identity.identify(request, response, request.user?.userId),
    );
  }

  @Post(':id/views')
  @ApiOperation({
    summary: 'Record one unique opening per account or guest browser',
  })
  view(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: OptionalAccessRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    response.setHeader('Cache-Control', 'private, no-store');
    return this.news.recordView(
      id,
      this.identity.identify(request, undefined, request.user?.userId),
    );
  }
}
