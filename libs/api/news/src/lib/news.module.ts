import { Module } from '@nestjs/common';
import { ApiAuthModule } from '@wm/api/auth';
import { DatabaseMainModule } from '@wm/api/database-main';
import { NewsController } from './news.controller';
import { AdminNewsController } from './admin-news.controller';
import { NewsIdentityService } from './services/news-identity.service';
import { NewsService } from './services/news.service';

/** Самостоятельный домен публикаций и уникальных открытий. */
@Module({
  imports: [ApiAuthModule, DatabaseMainModule],
  controllers: [NewsController, AdminNewsController],
  providers: [NewsIdentityService, NewsService],
})
export class NewsModule {}
