import { UnauthorizedException } from '@nestjs/common';
import { SurveyIdentityService } from './survey-identity.service';

describe('SurveyIdentityService', () => {
  const service = new SurveyIdentityService();
  it('issues an HttpOnly cookie and stores only its hash', () => {
    const cookie = jest.fn();
    const identity = service.identify({ cookies: {} }, { cookie });
    const token: unknown = cookie.mock.calls[0][1];
    expect(cookie).toHaveBeenCalledWith(
      'wm-survey-visitor',
      expect.any(String),
      expect.objectContaining({
        httpOnly: true,
        sameSite: 'lax',
        path: '/api/surveys',
      }),
    );
    expect(identity.browserKey).toMatch(/^[a-f0-9]{64}$/);
    expect(identity.browserKey).not.toBe(token);
    expect(
      service.identify({ cookies: { 'wm-survey-visitor': token } }).browserKey,
    ).toBe(identity.browserKey);
  });
  it('does not accept submission without an issued valid browser cookie', () => {
    expect(() => service.identify({ cookies: {} })).toThrow(
      UnauthorizedException,
    );
    expect(() =>
      service.identify({ cookies: { 'wm-survey-visitor': 'forged' } }),
    ).toThrow(UnauthorizedException);
  });
});
