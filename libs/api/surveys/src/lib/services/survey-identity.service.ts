import { Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import type { SurveyIdentity } from '../interfaces/survey-identity';

const COOKIE_NAME = 'wm-survey-visitor';
const COOKIE_AGE_MS = 365 * 24 * 60 * 60 * 1000;
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Выдаёт непредсказуемую HttpOnly-cookie; IP и fingerprint не используются. */
@Injectable()
export class SurveyIdentityService {
  identify(
    request: Pick<Request, 'cookies'>,
    response?: Pick<Response, 'cookie'>,
    userId?: number,
  ): SurveyIdentity {
    const cookies: unknown = request.cookies;
    const existing =
      cookies && typeof cookies === 'object' && COOKIE_NAME in cookies
        ? cookies[COOKIE_NAME]
        : undefined;
    let token =
      typeof existing === 'string' && UUID.test(existing)
        ? existing
        : undefined;
    if (!token) {
      if (!response)
        throw new UnauthorizedException(
          'Обновите список опросов перед отправкой.',
        );
      token = randomUUID();
      response.cookie(COOKIE_NAME, token, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env['NODE_ENV'] === 'production',
        maxAge: COOKIE_AGE_MS,
        path: '/api/surveys',
      });
    }
    return {
      browserKey: createHash('sha256').update(token).digest('hex'),
      userId,
    };
  }
}
