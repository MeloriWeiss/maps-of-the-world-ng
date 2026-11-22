import { Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { NEWS_IDENTITY } from '../consts/news-identity.config';
import type { NewsIdentity } from '../interfaces/news-identity';

/** Разделяет уникальные открытия аккаунтов и гостевых браузеров без хранения IP. */
@Injectable()
export class NewsIdentityService {
  identify(
    request: Pick<Request, 'cookies'>,
    response?: Pick<Response, 'cookie'>,
    userId?: number,
  ): NewsIdentity {
    if (userId !== undefined && !response)
      return this.#identity(`account:${userId}`, true);

    const cookies: unknown = request.cookies;
    const value =
      cookies && typeof cookies === 'object' && NEWS_IDENTITY.cookie in cookies
        ? cookies[NEWS_IDENTITY.cookie]
        : undefined;
    let token =
      typeof value === 'string' && NEWS_IDENTITY.uuid.test(value)
        ? value
        : undefined;

    if (!token) {
      if (!response)
        throw new UnauthorizedException(
          'Откройте новость перед отметкой просмотра.',
        );
      token = randomUUID();
      response.cookie(NEWS_IDENTITY.cookie, token, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env['NODE_ENV'] === 'production',
        maxAge: NEWS_IDENTITY.maxAge,
        path: NEWS_IDENTITY.path,
      });
    }

    return userId !== undefined
      ? this.#identity(`account:${userId}`, true)
      : this.#identity(`browser:${token}`, false);
  }

  #identity(value: string, authenticated: boolean): NewsIdentity {
    return {
      viewerKey: createHash('sha256').update(value).digest('hex'),
      authenticated,
    };
  }
}
