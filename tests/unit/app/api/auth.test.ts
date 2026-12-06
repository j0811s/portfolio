import { afterEach, describe, expect, it, vi } from 'vitest';
import { authOptions } from '@/src/app/api/auth/[...nextauth]/route';

// NextAuth v4 の CredentialsProvider は、渡した authorize を `options.authorize` に保持する（`authorize` 自体は既定の関数）
type Authorize = (credentials: Record<string, string> | undefined, req: unknown) => Promise<unknown>;
const authorize = (authOptions.providers[0] as unknown as { options: { authorize: Authorize } }).options
  .authorize;

describe('authOptions の authorize', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('環境変数と一致する ID・パスワードならユーザーを返す', async () => {
    vi.stubEnv('AUTH_USERNAME', 'admin');
    vi.stubEnv('AUTH_PASSWORD', 'secret');

    await expect(authorize({ username: 'admin', password: 'secret' }, {})).resolves.toMatchObject({
      id: '1',
      role: 'admin',
    });
  });

  it('パスワードが違えば null を返す', async () => {
    vi.stubEnv('AUTH_USERNAME', 'admin');
    vi.stubEnv('AUTH_PASSWORD', 'secret');

    await expect(authorize({ username: 'admin', password: 'wrong' }, {})).resolves.toBeNull();
  });

  it('環境変数が未設定で認証情報も無い（undefined === undefined）なら null を返す', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubEnv('AUTH_USERNAME', undefined);
    vi.stubEnv('AUTH_PASSWORD', undefined);

    await expect(authorize(undefined, {})).resolves.toBeNull();
  });

  it('環境変数が未設定で空文字の認証情報なら null を返す', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubEnv('AUTH_USERNAME', undefined);
    vi.stubEnv('AUTH_PASSWORD', undefined);

    await expect(authorize({ username: '', password: '' }, {})).resolves.toBeNull();
  });
});
