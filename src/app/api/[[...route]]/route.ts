import { cookies, draftMode } from 'next/headers';
import { Hono, type Context } from 'hono';
import { Resend } from 'resend';
import Anthropic, {
  APIConnectionError,
  APIError,
  InternalServerError,
  RateLimitError,
  RequestTimeoutError,
} from '@anthropic-ai/sdk';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/src/app/api/auth/[...nextauth]/route';
import { fetchBlogList } from '@/src/libs/microcms/blog';
import { buildSearchFilters } from '@/src/libs/blog/buildSearchFilters';
import { validateContact } from '@/src/libs/contact/validateContact';
import { createRateLimiter } from '@/src/libs/chat/rateLimiter';
import { truncateAssistantContent, validateChat } from '@/src/libs/chat/validateChat';
import {
  CHAT_MAX_TOKENS,
  CHAT_MODEL,
  CHAT_REFUSAL_REPLY,
  MASCOT_SYSTEM_PROMPT,
  mockChatReply,
} from '@/src/libs/chat/mascotPrompt';
// next/navigation の unstable_rethrow も内部で使っている判定関数。公開 API ではないため、
// Next.js の更新で壊れていないことを tests/unit/app/api の「本物の notFound()」のテストで確かめる
import {
  getAccessFallbackHTTPStatus,
  isHTTPAccessFallbackError,
} from 'next/dist/client/components/http-access-fallback/http-access-fallback';

const app = new Hono({ strict: false }).basePath('/api');

/**
 * microCMS の取得関数が投げたエラーを API のレスポンスに変換する。
 *
 * 取得関数は microCMS の 400 / 404 を `notFound()` に変換して投げる（handleMicroCMSError）ので、それだけを 404 にする。
 * それ以外（5xx・429・ネットワークエラーなど）は上流の障害なので 502 を返し、原因を追えるようログに残す。
 * ログには検索語などリクエストの中身を含めない（SDK のエラーメッセージはステータスと microCMS の応答文だけで、
 * リクエスト URL は含まない。400 のときの handleMicroCMSError の警告ログもクエリの値は出さない）。
 */
const respondFetchError = (c: Context, endpoint: string, error: unknown) => {
  if (isHTTPAccessFallbackError(error) && getAccessFallbackHTTPStatus(error) === 404) {
    return c.json({ error: 'Not found' }, 404);
  }

  // SDK のメッセージは改行を含む（`status: N\n  message is ...`）ため、ログが1行に収まるよう空白にまとめる
  const detail = (error instanceof Error ? error.message : String(error)).replace(/\s+/g, ' ');
  console.error(`[${endpoint}] microCMS からの取得に失敗しました: ${detail}`);
  return c.json({ error: 'Failed to fetch' }, 502);
};

/** クエリの整数が不正なことを表す値（未指定の `undefined` と区別する） */
const INVALID_QUERY = Symbol('invalid query');

/**
 * クエリの値を範囲付きの整数として読む。未指定・空文字は `undefined`（microCMS の既定値を使う）。
 *
 * `Number()` は `'1e2'` を 100、`' 1'` を 1、`'1.5'` を 1.5 にするため、先に文字列の形（`0` か `1-9` で始まる数字の並び）で
 * 確かめる。範囲外や形が違う値は microCMS に送ると 400 になり、`notFound()` 経由で 404 を返してしまうため、
 * 呼び出し側で 400 を返して microCMS には送らない。
 */
const parseIntegerQuery = (
  value: string | undefined,
  { min, max = Number.MAX_SAFE_INTEGER }: { min: number; max?: number }
): number | undefined | typeof INVALID_QUERY => {
  if (value === undefined || value === '') return undefined;
  if (!/^(0|[1-9]\d*)$/.test(value)) return INVALID_QUERY;
  const number = Number(value);
  return number >= min && number <= max ? number : INVALID_QUERY;
};

// microCMS のコンテンツ ID に使える文字は英大小文字・数字・`-`・`_` のみ（「コンテンツIDの設定」）で、
// リダイレクト先パスや Cookie 値に `/`・`..`・`;`・改行等が混入するのを防ぐ。
// 文字数は API 側で設定しない限り無制限のため、実運用で十分な上限として 100 文字を設ける。
// draftKey の形式は公開仕様が無いため、実際の値（英数字）を包含する同じパターンで検証する。
const DRAFT_PARAM_PATTERN = /^[A-Za-z0-9_-]{1,100}$/;

// プレビュー用
app.get('/draft', async (c) => {
  const id = c.req.query('id');
  const draftKey = c.req.query('draftKey');

  if (!id || !draftKey) {
    return c.text('id and draftKey are required', 400);
  }

  if (!DRAFT_PARAM_PATTERN.test(id) || !DRAFT_PARAM_PATTERN.test(draftKey)) {
    return c.text('invalid id or draftKey', 400);
  }

  const draft = await draftMode();
  draft.enable();

  const cookieStore = await cookies();
  cookieStore.set('draft_key', draftKey, {
    httpOnly: true,
    maxAge: 60 * 60,
    path: '/',
    sameSite: 'lax',
  });

  return c.redirect(`/blog/${id}/preview/`);
});

// プレビュー解除用
app.get('/draft/disable', async (c) => {
  const draft = await draftMode();
  draft.disable();

  const cookieStore = await cookies();
  cookieStore.delete('draft_key');

  return c.redirect('/');
});

// ブログ一覧
app.get('/blog', async (c) => {
  // 本文も検索対象（content[contains]）のため、未ログインで呼べると一致の有無から本文を推測できる。
  // クエリの検証や microCMS への問い合わせより前に確かめる
  const session = await getServerSession(authOptions);
  if (!session) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  const q = c.req.query('q');
  // limit は microCMS の上限の 100 まで（検索画面は LIMIT の 12 件ずつ取得する）。0 は件数だけを返す値で
  // （SDK の getAllContents が totalCount の取得に使う）、検索画面では使わないので受け付けない。
  // offset の上限は設けない（記事数を超えれば空の一覧が返るだけで、1 リクエストが 1 回の取得になるだけのため）
  const limit = parseIntegerQuery(c.req.query('limit'), { min: 1, max: 100 });
  const offset = parseIntegerQuery(c.req.query('offset'), { min: 0 });
  if (limit === INVALID_QUERY || offset === INVALID_QUERY) {
    return c.json({ error: 'Invalid query' }, 400);
  }
  try {
    const data = await fetchBlogList('blog', {
      filters: buildSearchFilters(q ?? ''),
      limit,
      offset,
      fields: 'id,title,eyecatch,publishedAt,updatedAt',
    });
    return c.json(data);
  } catch (error) {
    return respondFetchError(c, '/api/blog', error);
  }
});

// お問い合わせ
app.post('/contact', async (c) => {
  const session = await getServerSession(authOptions);
  if (!session) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid request body' }, 400);
  }

  const result = validateContact(body);
  if (!result.ok) {
    return c.json({ error: result.error }, 400);
  }
  const { name, email, subject, message } = result.value;

  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  const to = process.env.CONTACT_TO_EMAIL;
  if (!apiKey || !from || !to) {
    const missing = Object.entries({
      RESEND_API_KEY: apiKey,
      RESEND_FROM_EMAIL: from,
      CONTACT_TO_EMAIL: to,
    })
      .filter(([, value]) => !value)
      .map(([name]) => name);
    console.error(`[contact] 環境変数が未設定です: ${missing.join(', ')}`);
    return c.json({ error: 'Server misconfiguration' }, 500);
  }

  // モジュール評価時に初期化すると、キー未設定の環境（Vercel Preview など）で
  // ビルドが失敗するため、リクエスト時に生成する
  const resend = new Resend(apiKey);
  try {
    const { error } = await resend.emails.send({
      from,
      to,
      subject: `【お問い合わせ】${subject}`,
      text: `お名前: ${name}\nメールアドレス: ${email}\n\n${message}`,
      replyTo: email,
    });
    if (error) {
      // Resend の message には入力値が含まれうるため、エラー種別のみ出力する
      console.error(`[contact] メール送信に失敗しました: ${error.name}`);
      return c.json({ error: 'Failed to send email' }, 500);
    }
  } catch (e) {
    const detail = e instanceof Error ? e.name : 'Unknown error';
    console.error(`[contact] メール送信中に例外が発生しました: ${detail}`);
    return c.json({ error: 'Failed to send email' }, 500);
  }

  return c.json({ success: true });
});

/**
 * マスコットのチャットの回数の上限（クライアントの IP ごとに 1 分 10 回）。
 * このサーバーのインスタンスのメモリで数えるため、Vercel で複数のインスタンスに分かれたり、インスタンスが入れ替わったりすると
 * 数えきれない（使いすぎを抑える目安で、確実な上限ではない）
 */
const chatLimiter = createRateLimiter({ limit: 10, windowMs: 60_000 });

/**
 * レート制限に使うクライアントの IP。Vercel は x-forwarded-for を自分で付け直す（クライアントが送った値で偽れない）ため、
 * その先頭を使う。取れないときは 1 つの key にまとめて数える
 */
const clientIp = (c: Context): string =>
  c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';

/** cause を数段たどり、最初に見つかった code（undici の ECONNRESET など）を返す。メッセージは読まない */
const causeCode = (error: unknown): string | null => {
  // Node.js（undici）では APIConnectionError.cause が TypeError（fetch failed）で、code はさらにその cause にある
  let cause = error instanceof Error ? error.cause : undefined;
  for (let depth = 0; depth < 3 && typeof cause === 'object' && cause !== null; depth++) {
    const { code, cause: next } = cause as { code?: unknown; cause?: unknown };
    if (typeof code === 'string') return code;
    cause = next;
  }
  return null;
};

/**
 * SDK のエラーを、ログに出せる形にする。API のエラーはクラス名・ステータス・エラーの型（error.type）・リクエスト ID、
 * 通信エラーはクラス名と原因のコード。メッセージには送った発言が含まれうるため出さない
 */
const describeChatError = (error: unknown): string => {
  if (error instanceof APIConnectionError) {
    return `${error.name} (code: ${causeCode(error) ?? 'none'})`;
  }
  if (error instanceof APIError) {
    return `${error.name} (status: ${error.status ?? 'none'}, type: ${error.type ?? 'none'}, request-id: ${error.requestID ?? 'none'})`;
  }
  return error instanceof Error ? error.name : 'Unknown error';
};

/**
 * 待てば直るかもしれない SDK のエラー（混雑・サーバーの障害・通信エラー・タイムアウト）。
 * InternalServerError は 5xx・529（混雑）のクラスの親で、APIConnectionError はタイムアウトのクラスの親
 */
const isTransientChatError = (error: unknown): boolean =>
  error instanceof RateLimitError ||
  error instanceof InternalServerError ||
  error instanceof RequestTimeoutError ||
  error instanceof APIConnectionError;

/**
 * 返事の生成の失敗をレスポンスにする。一時的な障害は 502。それ以外の SDK のエラー（キーの誤り 401・権限 403・
 * リクエストの誤り 400・モデルが無い 404 など）は待っても直らない設定やコードの誤りなので 500 にする。
 * APIConnectionError も APIError の一種なので、一時的かどうかを先に判定する。SDK 以外のエラー（想定外）は 502 のまま
 */
const respondChatError = (c: Context, error: unknown) => {
  console.error(`[chat] 返事の生成に失敗しました: ${describeChatError(error)}`);
  if (error instanceof APIError && !isTransientChatError(error)) {
    return c.json({ error: 'Server misconfiguration' }, 500);
  }
  return c.json({ error: 'Failed to reply' }, 502);
};

// マスコットのチャット
app.post('/chat', async (c) => {
  const session = await getServerSession(authOptions);
  if (!session) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid request body' }, 400);
  }

  const result = validateChat(body);
  if (!result.ok) {
    return c.json({ error: result.error }, 400);
  }

  if (!chatLimiter.check(clientIp(c), Date.now())) {
    return c.json({ error: 'Too many requests' }, 429);
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    // 本番以外（next dev など）では、キーが無くても画面を確かめられるよう、API を呼ばずにモックの返事を返す。
    // 本番（Vercel・e2e のサーバー）では設定漏れなので 500 にする
    if (process.env.NODE_ENV !== 'production') {
      console.warn('[chat] ANTHROPIC_API_KEY が未設定のため、モックの返事を返します');
      const last = result.value.messages[result.value.messages.length - 1];
      return c.json({ reply: mockChatReply(last.content) });
    }
    console.error('[chat] 環境変数が未設定です: ANTHROPIC_API_KEY');
    return c.json({ error: 'Server misconfiguration' }, 500);
  }

  // モジュール評価時に初期化すると、キー未設定の環境（Vercel Preview など）でビルドが失敗するため、リクエスト時に生成する。
  // 既定（10 分・2 回の再試行）のままだと、返事を待つ画面が長く止まるため短くする
  const client = new Anthropic({ apiKey, timeout: 20_000, maxRetries: 1 });
  let message: Anthropic.Message;
  try {
    message = await client.messages.create({
      model: CHAT_MODEL,
      max_tokens: CHAT_MAX_TOKENS,
      // Haiku 5.5 は既定で考えてから答える。考える量は effort で抑える（thinking・temperature は送らない）
      output_config: { effort: 'low' },
      system: MASCOT_SYSTEM_PROMPT,
      messages: result.value.messages,
    });
  } catch (error) {
    return respondChatError(c, error);
  }

  // 安全のための分類器が断ったとき（HTTP 200 で stop_reason が refusal）。Haiku 5.5 には代わりのモデルで答え直す仕組みが無い
  if (message.stop_reason === 'refusal') {
    return c.json({ reply: CHAT_REFUSAL_REPLY });
  }

  // 考えた内容（thinking）のブロックが先に来ることがあるため、位置ではなく種類で文章だけを読む
  const reply = message.content
    .flatMap((block) => (block.type === 'text' ? [block.text] : []))
    .join('')
    .trim();
  if (!reply) {
    // 考えるだけで max_tokens を使い切ると、文章の無い返事になる
    console.error(`[chat] 返事に文章がありませんでした: stop_reason=${message.stop_reason}`);
    return c.json({ error: 'Failed to reply' }, 502);
  }
  if (message.stop_reason === 'max_tokens') {
    // 途中で切れた返事もそのまま返す。続くようなら CHAT_MAX_TOKENS か effort を見直す
    console.warn('[chat] 返事が max_tokens で切れました');
  }
  // 返事は次の送信で履歴として戻ってくるため、validateChat が受け付ける長さに収める
  return c.json({ reply: truncateAssistantContent(reply) });
});

export type AppType = typeof app;
// Next.js が第 2 引数で渡す context を Hono の env として受け取らないよう、req だけを渡す
const handler = (req: Request) => app.fetch(req);
export const GET = handler;
export const POST = handler;
