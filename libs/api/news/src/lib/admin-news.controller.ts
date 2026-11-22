import {
  Body,
  Controller,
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
  AdminNewsQueryDto,
  NewsAvailabilityDto,
  NewsDraftDto,
} from './dto/news.dto';
import { NewsService } from './services/news.service';

/** Создание, публикация и статистика доступны только ADMIN и SUPER_ADMIN. */
@Controller('admin/news')
@ApiTags('Admin news')
@UseGuards(JwtAccessGuard, RolesGuard)
@Roles(UserRole.admin, UserRole.superAdmin)
export class AdminNewsController {
  constructor(private readonly news: NewsService) {}

  @Get()
  @ApiOperation({
    summary: 'List news drafts and publications with unique opening counts',
  })
  list(@Query() query: AdminNewsQueryDto) {
    return this.news.adminList(query);
  }

  @Post()
  @ApiOperation({ summary: 'Create a news draft' })
  create(@Body() dto: NewsDraftDto) {
    return this.news.create(dto);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Read editable news and account/browser view totals',
  })
  details(@Param('id', ParseUUIDPipe) id: string) {
    return this.news.details(id);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Edit news while preserving a previously published URL',
  })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: NewsDraftDto) {
    return this.news.update(id, dto);
  }

  @Patch(':id/availability')
  @ApiOperation({
    summary: 'Publish or withdraw news without removing view history',
  })
  availability(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: NewsAvailabilityDto,
  ) {
    return this.news.availability(id, dto.active);
  }
}
