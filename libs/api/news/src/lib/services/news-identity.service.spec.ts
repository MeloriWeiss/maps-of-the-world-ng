import { NewsIdentityService } from './news-identity.service';

/** Проверяет границы идентификации: одинаковый аккаунт не зависит от гостевых cookies. */
describe('News visitor identity', () => {
  const identity = new NewsIdentityService();
  it('prepares the guest cookie during an authenticated read without changing the account identity', () => {
    const response = { cookie: jest.fn() };
    const account = identity.identify({ cookies: {} }, response, 8);
    expect(response.cookie).toHaveBeenCalledWith(
      'wm-news-visitor',
      expect.any(String),
      expect.objectContaining({ httpOnly: true }),
    );
    expect(account).toEqual(identity.identify({ cookies: {} }, undefined, 8));
  });
  it('deduplicates an account across browsers and separates guest identities', () => {
    const first = {
      cookies: { 'wm-news-visitor': '3b620d11-05a8-43bf-9eb3-9e7ac46fc632' },
    };
    const second = {
      cookies: { 'wm-news-visitor': '4b620d11-05a8-43bf-9eb3-9e7ac46fc632' },
    };
    expect(identity.identify(first, undefined, 8)).toEqual(
      identity.identify(second, undefined, 8),
    );
    expect(identity.identify(first)).not.toEqual(identity.identify(second));
    expect(identity.identify(first).viewerKey).not.toBe(
      first.cookies['wm-news-visitor'],
    );
    expect(identity.identify(first, undefined, 8).authenticated).toBe(true);
  });
});
