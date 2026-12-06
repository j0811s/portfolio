/**
 * NextAuth v4 の Credentials プロバイダーでログインするためのクライアント側の処理。
 *
 * `next-auth/react` の `signIn` は送信のたびに `/api/auth/providers` → `/api/auth/csrf` →
 * `/api/auth/callback/credentials` を直列に取得し、`trailingSlash: true` のためそれぞれに 308 が挟まる。
 * 本番（Vercel）ではこれらが関数の起動待ちと重なり、ログインボタンを押してから TOP が出るまで数秒かかっていた。
 * ここでは providers の取得を省き、末尾 `/` 付きの URL を直接取得して 308 を避ける。
 * CSRF トークンはフォームの表示時に先読みし、送信時は callback の POST だけで済むようにする。
 *
 * NextAuth v4 の HTTP の取り決め（`csrfToken` と `json=true` を付けて POST すると `{ url }` が返り、
 * 失敗は `url` がサインインページ（`error` パラメーター付き、CSRF 検証の失敗は `csrf=true`）になることで表す）に依存しているため、
 * NextAuth を更新したら tests/unit/libs/auth と tests/e2e/auth のテストで壊れていないことを確かめる。
 */

const AUTH_BASE_PATH = '/api/auth';

export type CredentialsSignInResult =
  | { status: 'success'; url: string }
  | { status: 'invalid-credentials' }
  | { status: 'error' };

/** NextAuth が失敗の応答で `url` に指定するページ（`pages.signIn` の `/auth`、既定のサインイン・エラーページ） */
const FAILURE_PATHNAMES = new Set([
  '/auth',
  '/auth/',
  '/api/auth/signin',
  '/api/auth/signin/',
  '/api/auth/error',
  '/api/auth/error/',
]);

/** `/api/auth/csrf/` から CSRF トークンを取得する。同時に CSRF Cookie も発行（または再利用）される */
export async function fetchCsrfToken(): Promise<string> {
  const res = await fetch(`${AUTH_BASE_PATH}/csrf/`, {
    credentials: 'same-origin',
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch CSRF token: ${res.status}`);
  }
  const data: unknown = await res.json();
  const token = (data as { csrfToken?: unknown } | null)?.csrfToken;
  if (typeof token !== 'string' || token === '') {
    throw new Error('CSRF token is missing in the response');
  }
  return token;
}

/**
 * ID とパスワードを `/api/auth/callback/credentials/` に送ってログインする。
 * 成功時の `url` は NextAuth の redirect コールバックを通った値だが、念のため同一オリジンでなければトップページにする。
 * ネットワークエラーや JSON 以外の応答（5xx の HTML など）は例外を投げる。
 */
export async function signInWithCredentials({
  username,
  password,
  callbackUrl,
  csrfToken,
}: {
  username: string;
  password: string;
  callbackUrl: string;
  csrfToken: string;
}): Promise<CredentialsSignInResult> {
  // react-doctor-disable-next-line react-doctor/no-fetch-response-used-without-status-check -- 直後で status を確かめている。ID・パスワードの誤りは 401 で本文に { url } が入るため、res.ok だけでは判定できない
  const res = await fetch(`${AUTH_BASE_PATH}/callback/credentials/`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ username, password, csrfToken, callbackUrl, json: 'true' }),
  });
  // NextAuth は成功と CSRF 検証の失敗を 200、ID・パスワードの誤りを 401 で返す（どちらも本文は { url } の JSON）
  if (!res.ok && res.status !== 401) {
    throw new Error(`Unexpected sign-in response: ${res.status}`);
  }
  const data: unknown = await res.json();
  const rawUrl = (data as { url?: unknown } | null)?.url;
  if (typeof rawUrl !== 'string') {
    throw new Error(`Unexpected sign-in response: ${res.status}`);
  }
  const url = new URL(rawUrl, window.location.origin);

  // 成功・失敗は、クエリの `error` ではなく NextAuth が送り先にしたページで判定する
  // （成功時の callbackUrl に `?error=1` が含まれていても成功のまま）
  if (FAILURE_PATHNAMES.has(url.pathname)) {
    return url.searchParams.get('error') === 'CredentialsSignin'
      ? { status: 'invalid-credentials' }
      : { status: 'error' }; // csrf=true（CSRF 検証の失敗）や Configuration などのその他の error
  }
  if (!res.ok) {
    // 401 なのに失敗のページではない応答
    throw new Error(`Unexpected sign-in response: ${res.status}`);
  }
  // 同一オリジン以外（`javascript:` など origin が不透明なものを含む）へは遷移させず、トップページにする
  const destination =
    url.origin === window.location.origin ? url : new URL('/', window.location.origin);
  return { status: 'success', url: destination.href };
}

/**
 * ログイン後の遷移。クライアント側の遷移（router.replace）だと、プリフェッチできない `/`（未ログインでは proxy が
 * `/auth` へ転送する）への遷移でルートの `loading.tsx` が先に表示され、React が Suspense のフォールバックを
 * 最低 300ms 見せるため、RSC が届いた後も待たされていた。ドキュメントごと取得したほうが速い。
 * 履歴にログイン画面を残さないよう replace を使う。
 */
export function navigateAfterSignIn(url: string): void {
  window.location.replace(url);
}
