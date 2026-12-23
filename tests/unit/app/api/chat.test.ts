// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APIConnectionError, APIConnectionTimeoutError, APIError } from '@anthropic-ai/sdk';
import {
  CHAT_MAX_TOKENS,
  CHAT_MODEL,
  CHAT_REFUSAL_REPLY,
  MASCOT_SYSTEM_PROMPT,
} from '@/src/libs/chat/mascotPrompt';
import { CHAT_ASSISTANT_MAX_LENGTH } from '@/src/libs/chat/validateChat';

const { create, AnthropicMock, getServerSession } = vi.hoisted(() => {
  const create = vi.fn();
  // 本物の SDK のうち、クライアント（default）だけを差し替える。エラーのクラスは本物を使う
  const AnthropicMock = vi.fn(function (this: { messages: { create: typeof create } }) {
    this.messages = { create };
  });
  const getServerSession = vi.fn();
  return { create, AnthropicMock, getServerSession };
});

vi.mock('@anthropic-ai/sdk', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@anthropic-ai/sdk')>()),
  default: AnthropicMock,
}));
vi.mock('next-auth', () => ({ getServerSession }));
vi.mock('next/headers', () => ({ cookies: vi.fn(), draftMode: vi.fn() }));
vi.mock('@/src/app/api/auth/[...nextauth]/route', () => ({ authOptions: {} }));
vi.mock('@/src/libs/microcms/blog', () => ({ fetchBlogList: vi.fn() }));

const validBody = {
  messages: [
    { role: 'user', content: 'こんにちは' },
    { role: 'assistant', content: 'こんにちは！なにかお手伝いできる？' },
    { role: 'user', content: '  投稿はどこで見られる？ ' },
  ],
};

/** Messages API の返事（必要なところだけ） */
const apiMessage = (
  content: ({ type: 'text'; text: string } | { type: 'thinking'; thinking: string })[],
  stop_reason = 'end_turn'
) => ({ id: 'msg_1', type: 'message', role: 'assistant', content, stop_reason });

const loadRoute = () => import('@/src/app/api/[[...route]]/route');

const postChat = async (body: unknown = validBody, ip = '203.0.113.1') => {
  const { POST } = await loadRoute();
  return POST(
    new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': ip },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    })
  );
};

describe('POST /api/chat', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('ANTHROPIC_API_KEY', 'sk-ant-test');
    getServerSession.mockResolvedValue({ user: { name: 'test' } });
    create.mockResolvedValue(apiMessage([{ type: 'text', text: '投稿のページで見られるよ！' }]));
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it('ANTHROPIC_API_KEY が未設定でもモジュールを読み込める', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', undefined);
    await expect(loadRoute()).resolves.toBeDefined();
  });

  it('Haiku 5.5 に effort low・max_tokens・system プロンプトと検証した履歴を渡し、返事の文章を返す', async () => {
    const res = await postChat();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ reply: '投稿のページで見られるよ！' });
    expect(AnthropicMock).toHaveBeenCalledWith(expect.objectContaining({ apiKey: 'sk-ant-test' }));
    // thinking・temperature などを送らない（Haiku 5.5 では 400 になるものがある）ことも、引数の全体で確かめる
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0]).toEqual({
      model: 'claude-haiku-5-5',
      max_tokens: 1000,
      output_config: { effort: 'low' },
      system: MASCOT_SYSTEM_PROMPT,
      messages: [
        { role: 'user', content: 'こんにちは' },
        { role: 'assistant', content: 'こんにちは！なにかお手伝いできる？' },
        { role: 'user', content: '投稿はどこで見られる？' },
      ],
    });
    expect(CHAT_MODEL).toBe('claude-haiku-5-5');
    expect(CHAT_MAX_TOKENS).toBe(1000);
  });

  it('考えた内容（thinking）のブロックは返さず、文章のブロックだけをつなげて返す', async () => {
    create.mockResolvedValue(
      apiMessage([
        { type: 'thinking', thinking: '' },
        { type: 'text', text: 'こんにちは。' },
        { type: 'text', text: 'げんきだよ！' },
      ])
    );

    const res = await postChat();

    expect(await res.json()).toEqual({ reply: 'こんにちは。げんきだよ！' });
  });

  it(`返事が ${CHAT_ASSISTANT_MAX_LENGTH} 文字を超えたら、その長さに切り詰める（次の送信の履歴として通るように）`, async () => {
    create.mockResolvedValue(
      apiMessage([{ type: 'text', text: 'あ'.repeat(CHAT_ASSISTANT_MAX_LENGTH + 10) }])
    );

    const res = await postChat();

    expect(((await res.json()) as { reply: string }).reply).toBe(
      'あ'.repeat(CHAT_ASSISTANT_MAX_LENGTH)
    );
  });

  it('切り詰めはコードポイントで数え、サロゲートペアを途中で切らない（切った返事は次の送信の履歴として通る）', async () => {
    const long = `あ${'🤖'.repeat(CHAT_ASSISTANT_MAX_LENGTH)}`;
    create.mockResolvedValue(apiMessage([{ type: 'text', text: long }]));

    const { reply } = (await (await postChat()).json()) as { reply: string };

    expect(reply).toBe(`あ${'🤖'.repeat(CHAT_ASSISTANT_MAX_LENGTH - 1)}`);
    const next = await postChat({
      messages: [
        { role: 'user', content: 'こんにちは' },
        { role: 'assistant', content: reply },
        { role: 'user', content: 'つづき' },
      ],
    });
    expect(next.status).toBe(200);
  });

  it('安全のための分類器が断った（stop_reason が refusal）ときは、決まったお詫びの返事を返す', async () => {
    create.mockResolvedValue(apiMessage([], 'refusal'));

    const res = await postChat();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ reply: CHAT_REFUSAL_REPLY });
  });

  it('max_tokens で切れても文章があれば返し、切れたことをログに出す', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    create.mockResolvedValue(apiMessage([{ type: 'text', text: 'えっとね、' }], 'max_tokens'));

    const res = await postChat();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ reply: 'えっとね、' });
    expect(console.warn).toHaveBeenCalledWith('[chat] 返事が max_tokens で切れました');
  });

  it('考えるだけで上限を使い切り、文章が無いときは 502 を返す', async () => {
    create.mockResolvedValue(apiMessage([{ type: 'thinking', thinking: '' }], 'max_tokens'));

    const res = await postChat();

    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: 'Failed to reply' });
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('max_tokens'));
  });

  it('未認証なら、キーが未設定でもボディが不正でも、何よりも先に 401 を返す', async () => {
    getServerSession.mockResolvedValue(null);
    vi.stubEnv('ANTHROPIC_API_KEY', undefined);

    const res = await postChat('{not json');

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'Unauthorized' });
    expect(AnthropicMock).not.toHaveBeenCalled();
  });

  it('本番で ANTHROPIC_API_KEY が未設定なら 500 を返し、変数名だけをログに出してクライアントを作らない', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('ANTHROPIC_API_KEY', undefined);

    const res = await postChat();

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Server misconfiguration' });
    expect(AnthropicMock).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('ANTHROPIC_API_KEY'));
  });

  describe('本番以外で ANTHROPIC_API_KEY が未設定のとき（モックの返事）', () => {
    beforeEach(() => {
      vi.stubEnv('NODE_ENV', 'development');
      vi.stubEnv('ANTHROPIC_API_KEY', undefined);
      vi.spyOn(console, 'warn').mockImplementation(() => {});
    });

    it('API を呼ばずに、モックだと分かる返事に最後の発言の先頭を添えて返す', async () => {
      const res = await postChat();

      expect(res.status).toBe(200);
      const { reply } = (await res.json()) as { reply: string };
      expect(reply).toMatch(/^（モックの返事）/);
      expect(reply).toContain('「投稿はどこで見られる？」');
      expect(AnthropicMock).not.toHaveBeenCalled();
      expect(create).not.toHaveBeenCalled();
    });

    it('最後の発言が 30 文字を超えたら、先頭の 30 文字（コードポイント）だけを添える', async () => {
      const long = `${'🤖'.repeat(29)}あいうえお`;

      const res = await postChat({ messages: [{ role: 'user', content: long }] });

      const { reply } = (await res.json()) as { reply: string };
      expect(reply).toContain(`「${'🤖'.repeat(29)}あ…」`);
    });

    it('認証・検証・レート制限はいつもどおり先に確かめる', async () => {
      expect((await postChat({ messages: [] })).status).toBe(400);
      for (let i = 0; i < 10; i++) expect((await postChat()).status).toBe(200);
      expect((await postChat()).status).toBe(429);

      getServerSession.mockResolvedValue(null);
      expect((await postChat()).status).toBe(401);
    });
  });

  describe('入力の検証', () => {
    it('JSON として不正なボディは 400 を返す', async () => {
      const res = await postChat('{not json');

      expect(res.status).toBe(400);
      expect(create).not.toHaveBeenCalled();
    });

    it.each([
      ['messages が無い', {}],
      ['user で終わらない', { messages: validBody.messages.slice(0, 2) }],
      [
        'user の発言が 500 文字を超える',
        { messages: [{ role: 'user', content: 'あ'.repeat(501) }] },
      ],
      [
        '20 件以上（10 往復を超える）',
        {
          messages: Array.from({ length: 21 }, (_, i) => ({
            role: i % 2 === 0 ? 'user' : 'assistant',
            content: 'a',
          })),
        },
      ],
    ])('%s なら 400 を返し、API を呼ばない', async (_, body) => {
      const res = await postChat(body);

      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: expect.any(String) });
      expect(create).not.toHaveBeenCalled();
    });
  });

  describe('レート制限', () => {
    it('同じ IP から 1 分に 10 回までは通し、11 回目は 429 を返して API を呼ばない', async () => {
      for (let i = 0; i < 10; i++) {
        expect((await postChat()).status).toBe(200);
      }

      const res = await postChat();

      expect(res.status).toBe(429);
      expect(await res.json()).toEqual({ error: 'Too many requests' });
      expect(create).toHaveBeenCalledTimes(10);
    });

    it('IP ごとに数える（x-forwarded-for の先頭を使う）', async () => {
      for (let i = 0; i < 10; i++) await postChat(validBody, '203.0.113.1, 10.0.0.1');

      expect((await postChat(validBody, '203.0.113.1')).status).toBe(429);
      expect((await postChat(validBody, '198.51.100.7')).status).toBe(200);
    });

    it('1 分たつと、また通す', async () => {
      const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
      for (let i = 0; i < 10; i++) await postChat();
      expect((await postChat()).status).toBe(429);

      now.mockReturnValue(1_000_000 + 60_000);

      expect((await postChat()).status).toBe(200);
    });

    it('検証で弾いたリクエストは数えない', async () => {
      for (let i = 0; i < 10; i++) await postChat({ messages: [] });

      expect((await postChat()).status).toBe(200);
    });
  });

  describe('API のエラー', () => {
    /** API が返したエラー（SDK がステータスから作る本物のクラス） */
    const apiError = (status: number, type: string) =>
      APIError.generate(
        status,
        { type: 'error', error: { type, message: '投稿はどこで見られる？' } },
        undefined,
        new Headers({ 'request-id': 'req_test' })
      );

    it.each([
      ['RateLimitError', apiError(429, 'rate_limit_error')],
      ['InternalServerError', apiError(500, 'api_error')],
      ['OverloadedError', apiError(529, 'overloaded_error')],
      ['RequestTimeoutError', apiError(408, 'timeout_error')],
      ['APIConnectionError', new APIConnectionError({ message: 'connection failed' })],
      ['APIConnectionTimeoutError', new APIConnectionTimeoutError()],
      ['Error', new Error('unexpected')],
    ])('一時的な障害（%s）なら 502 を返し、エラーの種類をログに出す', async (name, error) => {
      create.mockRejectedValue(error);

      const res = await postChat();

      expect(res.status).toBe(502);
      expect(await res.json()).toEqual({ error: 'Failed to reply' });
      expect(console.error).toHaveBeenCalledWith(expect.stringContaining(name));
    });

    it.each([
      ['AuthenticationError', apiError(401, 'authentication_error')],
      ['PermissionDeniedError', apiError(403, 'permission_error')],
      ['BadRequestError', apiError(400, 'invalid_request_error')],
      ['NotFoundError', apiError(404, 'not_found_error')],
    ])('待っても直らない SDK のエラー（%s）なら 500 を返す', async (name, error) => {
      create.mockRejectedValue(error);

      const res = await postChat();

      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({ error: 'Server misconfiguration' });
      expect(console.error).toHaveBeenCalledWith(expect.stringContaining(name));
    });

    it('API のエラーは、ステータス・エラーの型・リクエスト ID をログに出し、メッセージは出さない', async () => {
      create.mockRejectedValue(apiError(529, 'overloaded_error'));

      await postChat();

      const logged = vi.mocked(console.error).mock.calls.flat().join('\n');
      expect(logged).toContain('status: 529');
      expect(logged).toContain('type: overloaded_error');
      expect(logged).toContain('request-id: req_test');
      expect(logged).not.toContain('投稿はどこで見られる？');
    });

    it('通信エラーは、原因（fetch failed の cause）のコードをログに出し、メッセージは出さない', async () => {
      // Node.js（undici）の形: TypeError('fetch failed') の cause に code の付いたエラーがある
      const socketError = Object.assign(new Error('other side closed: 投稿はどこで見られる？'), {
        code: 'UND_ERR_SOCKET',
      });
      const fetchFailed = new TypeError('fetch failed: 投稿はどこで見られる？', {
        cause: socketError,
      });
      create.mockRejectedValue(
        new APIConnectionError({ message: 'Connection failed', cause: fetchFailed })
      );

      await postChat();

      const logged = vi.mocked(console.error).mock.calls.flat().join('\n');
      expect(logged).toContain('APIConnectionError (code: UND_ERR_SOCKET)');
      expect(logged).not.toContain('投稿はどこで見られる？');
    });

    it('ログに送った発言を含めない', async () => {
      create.mockRejectedValue(new Error('投稿はどこで見られる？'));

      await postChat();

      const logged = vi.mocked(console.error).mock.calls.flat().join('\n');
      expect(logged).not.toContain('投稿はどこで見られる？');
    });
  });
});

describe('MASCOT_SYSTEM_PROMPT', () => {
  it('導線を隠している職務経歴書とお問い合わせには触れない', () => {
    expect(MASCOT_SYSTEM_PROMPT).not.toMatch(/resume|職務経歴|contact|お問い合わせ/i);
  });

  it('案内するページ（トップ・投稿・ナビの部屋）のパスを書いている', () => {
    for (const path of ['（/）', '/blog/', '/room/']) {
      expect(MASCOT_SYSTEM_PROMPT).toContain(path);
    }
  });
});
