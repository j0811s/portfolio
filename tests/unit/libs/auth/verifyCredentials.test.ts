import { afterEach, describe, expect, it, vi } from 'vitest';
import { verifyCredentials } from '@/src/libs/auth/verifyCredentials';

const expected = { username: 'admin-user', password: 'correct-horse' };

describe('verifyCredentials', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('ID とパスワードが両方一致すれば true', () => {
    expect(verifyCredentials({ username: 'admin-user', password: 'correct-horse' }, expected)).toBe(
      true,
    );
  });

  it('ID が違えば false', () => {
    expect(verifyCredentials({ username: 'other', password: 'correct-horse' }, expected)).toBe(
      false,
    );
  });

  it('パスワードが違えば false', () => {
    expect(verifyCredentials({ username: 'admin-user', password: 'wrong' }, expected)).toBe(false);
  });

  // undefined === undefined で誰でもログインできていた不具合の回帰テスト
  it('環境変数が両方未設定なら、入力が空・未指定でも false', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(verifyCredentials({}, {})).toBe(false);
    expect(verifyCredentials({ username: undefined, password: undefined }, {})).toBe(false);
    expect(verifyCredentials({ username: '', password: '' }, {})).toBe(false);
  });

  it('環境変数の片方が未設定なら false（入力が一致していても）', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(
      verifyCredentials({ username: 'admin-user', password: '' }, { username: 'admin-user' }),
    ).toBe(false);
    expect(
      verifyCredentials({ username: '', password: 'correct-horse' }, { password: 'correct-horse' }),
    ).toBe(false);
  });

  it('環境変数が空文字なら false', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(verifyCredentials({ username: '', password: '' }, { username: '', password: '' })).toBe(
      false,
    );
  });

  it('入力が文字列でなければ false', () => {
    expect(verifyCredentials({ username: 123, password: 'correct-horse' }, expected)).toBe(false);
    expect(verifyCredentials({ username: 'admin-user', password: {} }, expected)).toBe(false);
    expect(verifyCredentials({ username: null, password: null }, expected)).toBe(false);
    expect(verifyCredentials({}, expected)).toBe(false);
  });

  it('長さが違う入力でも例外を投げずに false', () => {
    expect(() =>
      verifyCredentials({ username: 'a', password: 'x'.repeat(10_000) }, expected),
    ).not.toThrow();
    expect(verifyCredentials({ username: 'a', password: 'x'.repeat(10_000) }, expected)).toBe(false);
  });

  it('未設定の環境変数名をログに出し、値や入力はログに出さない', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    verifyCredentials({ username: 'secret-input-user', password: 'secret-input-pass' }, {});

    const logged = JSON.stringify(errorSpy.mock.calls);
    expect(errorSpy).toHaveBeenCalled();
    expect(logged).toContain('AUTH_USERNAME');
    expect(logged).toContain('AUTH_PASSWORD');
    expect(logged).not.toContain('secret-input-user');
    expect(logged).not.toContain('secret-input-pass');
  });

  it('片方だけ未設定ならその変数名だけをログに出す', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    verifyCredentials({ username: 'u', password: 'p' }, { username: 'configured-user' });

    const logged = JSON.stringify(errorSpy.mock.calls);
    expect(logged).toContain('AUTH_PASSWORD');
    expect(logged).not.toContain('AUTH_USERNAME');
    expect(logged).not.toContain('configured-user');
  });
});
