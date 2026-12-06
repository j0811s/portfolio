import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchCsrfToken, signInWithCredentials } from '@/src/libs/auth/credentialsSignIn';

const fetchMock = vi.fn();

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const params = { username: 'user', password: 'pass', callbackUrl: '/blog/', csrfToken: 'token' };

describe('credentialsSignIn', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('fetchCsrfToken', () => {
    // trailingSlash: true のため、末尾 / が無いと 308 のリダイレクトが 1 往復増える
    it('末尾 / 付きの /api/auth/csrf/ からトークンを取得する', async () => {
      fetchMock.mockResolvedValue(jsonResponse({ csrfToken: 'abc' }));

      await expect(fetchCsrfToken()).resolves.toBe('abc');
      expect(fetchMock).toHaveBeenCalledWith('/api/auth/csrf/', {
        credentials: 'same-origin',
        cache: 'no-store',
      });
    });

    it('200 以外は例外を投げる', async () => {
      fetchMock.mockResolvedValue(new Response('error', { status: 500 }));

      await expect(fetchCsrfToken()).rejects.toThrow('500');
    });

    it('トークンが無い応答は例外を投げる', async () => {
      fetchMock.mockResolvedValue(jsonResponse({}));

      await expect(fetchCsrfToken()).rejects.toThrow('missing');
    });
  });

  describe('signInWithCredentials', () => {
    it('providers を取得せず、末尾 / 付きの callback に json=true でフォームを POST する', async () => {
      fetchMock.mockResolvedValue(jsonResponse({ url: 'http://localhost:3000/blog/' }));

      await signInWithCredentials(params);

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe('/api/auth/callback/credentials/');
      expect(init.method).toBe('POST');
      expect(init.headers).toEqual({ 'Content-Type': 'application/x-www-form-urlencoded' });
      expect(Object.fromEntries(init.body as URLSearchParams)).toEqual({
        username: 'user',
        password: 'pass',
        csrfToken: 'token',
        callbackUrl: '/blog/',
        json: 'true',
      });
    });

    it('成功したら NextAuth が返した URL を返す', async () => {
      fetchMock.mockResolvedValue(jsonResponse({ url: 'http://localhost:3000/blog/' }));

      await expect(signInWithCredentials(params)).resolves.toEqual({
        status: 'success',
        url: 'http://localhost:3000/blog/',
      });
    });

    it.each([
      ['/auth ページ', 'http://localhost:3000/auth?error=CredentialsSignin&provider=credentials'],
      ['/auth/ ページ', 'http://localhost:3000/auth/?error=CredentialsSignin&provider=credentials'],
      ['/api/auth/signin ページ', 'http://localhost:3000/api/auth/signin?error=CredentialsSignin'],
    ])('ID・パスワードが違う（401・%s の error=CredentialsSignin）なら invalid-credentials を返す', async (_, url) => {
      fetchMock.mockResolvedValue(jsonResponse({ url }, 401));

      await expect(signInWithCredentials(params)).resolves.toEqual({ status: 'invalid-credentials' });
    });

    // NextAuth は CSRF 検証の失敗を error なし・200 の signin?csrf=true で返す
    it('signin?csrf=true が返ったら error を返す', async () => {
      fetchMock.mockResolvedValue(jsonResponse({ url: 'http://localhost:3000/api/auth/signin?csrf=true' }));

      await expect(signInWithCredentials(params)).resolves.toEqual({ status: 'error' });
    });

    it('error=Configuration などその他の error は一般的な失敗（error）として扱う', async () => {
      fetchMock.mockResolvedValue(jsonResponse({ url: 'http://localhost:3000/auth?error=Configuration' }));

      await expect(signInWithCredentials(params)).resolves.toEqual({ status: 'error' });
    });

    it('成功の URL（callbackUrl）に error パラメーターが含まれていても成功として扱う', async () => {
      fetchMock.mockResolvedValue(jsonResponse({ url: 'http://localhost:3000/blog/?error=1' }));

      await expect(signInWithCredentials(params)).resolves.toEqual({
        status: 'success',
        url: 'http://localhost:3000/blog/?error=1',
      });
    });

    // jsdom の既定のオリジンは http://localhost:3000
    it('同一オリジン以外の URL が返っても遷移させず、同一オリジンのトップページにする', async () => {
      fetchMock.mockResolvedValue(jsonResponse({ url: 'https://evil.example/phish' }));

      await expect(signInWithCredentials(params)).resolves.toEqual({
        status: 'success',
        url: `${window.location.origin}/`,
      });
    });

    it('javascript: の URL が返っても同一オリジンのトップページにする', async () => {
      fetchMock.mockResolvedValue(jsonResponse({ url: 'javascript:alert(1)' }));

      await expect(signInWithCredentials(params)).resolves.toEqual({
        status: 'success',
        url: `${window.location.origin}/`,
      });
    });

    it('JSON 以外の応答（5xx の HTML など）は例外を投げる', async () => {
      fetchMock.mockResolvedValue(new Response('<html>error</html>', { status: 502 }));

      await expect(signInWithCredentials(params)).rejects.toThrow();
    });

    it('url を含まない応答は例外を投げる', async () => {
      fetchMock.mockResolvedValue(jsonResponse({ message: 'oops' }, 500));

      await expect(signInWithCredentials(params)).rejects.toThrow('500');
    });

    it('401 なのに失敗のページではない応答は成功として扱わず例外を投げる', async () => {
      fetchMock.mockResolvedValue(jsonResponse({ url: 'http://localhost:3000/' }, 401));

      await expect(signInWithCredentials(params)).rejects.toThrow('401');
    });

    it('5xx は本文を読まずに例外を投げる', async () => {
      fetchMock.mockResolvedValue(jsonResponse({ url: 'http://localhost:3000/' }, 500));

      await expect(signInWithCredentials(params)).rejects.toThrow('500');
    });

    it('ネットワークエラーは例外を投げる', async () => {
      fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));

      await expect(signInWithCredentials(params)).rejects.toThrow('Failed to fetch');
    });
  });
});
