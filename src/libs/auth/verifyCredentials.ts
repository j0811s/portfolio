import { createHash, timingSafeEqual } from 'node:crypto';

type CredentialsInput = { username?: unknown; password?: unknown };
type ExpectedCredentials = { username?: string; password?: string };

/** SHA-256 で固定長（32 バイト）にそろえてから比較し、長さの違いを漏らさない */
const safeEqual = (a: string, b: string): boolean =>
  timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());

/**
 * ログインの ID・パスワードを、環境変数の値とタイミング攻撃に強い方法で照合する。
 *
 * - 期待値（`AUTH_USERNAME` / `AUTH_PASSWORD`）が未設定・空文字なら、入力に関わらず拒否する
 *   （`undefined === undefined` で誰でも通っていた不具合の防止）。未設定の変数名だけをログに出し、値や入力は出さない
 * - 入力が文字列でなければ拒否する
 * - ID とパスワードは両方とも比較してから判定する（片方の結果で処理時間が変わらないように）
 */
export const verifyCredentials = (
  input: CredentialsInput,
  expected: ExpectedCredentials
): boolean => {
  const missing = [
    ...(expected.username ? [] : ['AUTH_USERNAME']),
    ...(expected.password ? [] : ['AUTH_PASSWORD']),
  ];
  if (!expected.username || !expected.password) {
    console.error(`認証情報の環境変数が未設定のためログインを拒否しました: ${missing.join(', ')}`);
    return false;
  }

  if (typeof input.username !== 'string' || typeof input.password !== 'string') {
    return false;
  }

  const usernameMatched = safeEqual(input.username, expected.username);
  const passwordMatched = safeEqual(input.password, expected.password);
  return usernameMatched && passwordMatched;
};
