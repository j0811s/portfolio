import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MascotChat } from '@/src/features/mascot/components/MascotChat';
import type { ChatAnchor } from '@/src/features/mascot/libs/chatPlacement';

const anchor: ChatAnchor = { x: 20, y: 20, size: 80, viewport: { w: 1280, h: 800 } };

/** fetch の返事（必要なところだけ） */
const respond = (status: number, body: unknown) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

/** 送ったリクエストのボディ（n 回目） */
const sentBody = (fetchMock: ReturnType<typeof vi.fn>, n = 0) =>
  JSON.parse(fetchMock.mock.calls[n][1].body as string) as {
    messages: { role: string; content: string }[];
  };

const renderChat = () => {
  const onFace = vi.fn();
  const onClose = vi.fn();
  const inputRef = createRef<HTMLTextAreaElement>();
  const result = render(
    <MascotChat anchor={anchor} inputRef={inputRef} onFace={onFace} onClose={onClose} />
  );
  const input = screen.getByRole('textbox', { name: 'マスコットに話しかける' });
  const type = (value: string) => fireEvent.change(input, { target: { value } });
  const pressEnter = (init: KeyboardEventInit & { keyCode?: number } = {}) =>
    fireEvent.keyDown(input, { key: 'Enter', ...init });
  return { ...result, onFace, onClose, inputRef, input, type, pressEnter };
};

/** 発言の並びの中から探す（返事は読み上げ用の器にも入るため、画面全体からは 2 つ見つかる） */
const logFind = (text: string) => within(screen.getByRole('list')).findByText(text);

describe('MascotChat', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn().mockResolvedValue(respond(200, { reply: 'こんにちは！' }));
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    window.history.replaceState(null, '', '/');
  });

  it('名前の付いたダイアログとして開き、入力欄にフォーカスする', () => {
    const { input, inputRef } = renderChat();

    expect(screen.getByRole('dialog', { name: 'マスコットとおしゃべり' })).toBeTruthy();
    expect(document.activeElement).toBe(input);
    expect(inputRef.current).toBe(input);
  });

  it('マスコットの頭の上に置く（下端を家の上端から 12px 上、幅 320px）', () => {
    renderChat();
    const dialog = screen.getByRole('dialog');

    expect(dialog.style.bottom).toBe('112px');
    expect(dialog.style.left).toBe('12px');
    expect(dialog.style.width).toBe('320px');
  });

  it('Enter で送ると、発言と返事を並べて返事を読み上げ、待っている・返事が来た表情を伝える', async () => {
    const { type, pressEnter, input, onFace } = renderChat();

    type('  こんにちは ');
    pressEnter();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/chat');
    expect(fetchMock.mock.calls[0][1].method).toBe('POST');
    expect(sentBody(fetchMock)).toEqual({ messages: [{ role: 'user', content: 'こんにちは' }] });
    expect(onFace).toHaveBeenCalledWith('chatWait');
    expect((input as HTMLTextAreaElement).value).toBe('');

    const log = screen.getByRole('list');
    expect(await within(log).findByText('こんにちは！')).toBeTruthy();
    expect(within(log).getByText('こんにちは')).toBeTruthy();
    expect(onFace).toHaveBeenLastCalledWith('chatReply');
    const live = document.querySelector('[aria-live="polite"]');
    expect(live?.textContent).toBe('こんにちは！');
  });

  it('同じ文の返事が続いても、読み上げの器の中身を入れ替えて読み上げ直す', async () => {
    const { type, pressEnter } = renderChat();
    const live = document.querySelector('[aria-live="polite"]');

    type('ひとつめ');
    pressEnter();
    await waitFor(() => expect(screen.queryByText('考え中…')).toBeNull());
    const first = live?.firstChild;
    expect(live?.textContent).toBe('こんにちは！');

    type('ふたつめ');
    pressEnter();
    await waitFor(() => expect(screen.queryByText('考え中…')).toBeNull());

    expect(within(screen.getByRole('list')).getAllByText('こんにちは！')).toHaveLength(2);
    expect(live?.textContent).toBe('こんにちは！');
    expect(live?.firstChild).not.toBe(first);
  });

  it('送るボタンでも送れる', async () => {
    const { type } = renderChat();

    type('やあ');
    fireEvent.click(screen.getByRole('button', { name: '送る' }));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await logFind('こんにちは！')).toBeTruthy();
  });

  it('Shift+Enter・変換を確定する Enter（isComposing・keyCode 229）では送らない', () => {
    const { type, pressEnter } = renderChat();
    type('こんにちは');

    pressEnter({ shiftKey: true });
    pressEnter({ isComposing: true });
    pressEnter({ keyCode: 229 });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('空白だけでは送れない（ボタンも押せない）', () => {
    const { type, pressEnter } = renderChat();

    type(' \n ');
    pressEnter();

    expect(fetchMock).not.toHaveBeenCalled();
    expect((screen.getByRole('button', { name: '送る' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('返事を待っているあいだは「考え中」を出し、次の発言を送らない', async () => {
    let resolve: (value: unknown) => void = () => {};
    fetchMock.mockReturnValue(new Promise((r) => (resolve = r)));
    const { type, pressEnter } = renderChat();

    type('ひとつめ');
    pressEnter();
    type('ふたつめ');
    pressEnter();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByText('考え中…')).toBeTruthy();
    expect((screen.getByRole('button', { name: '送る' }) as HTMLButtonElement).disabled).toBe(true);

    await act(async () => resolve(respond(200, { reply: 'こたえ' })));
    expect(screen.queryByText('考え中…')).toBeNull();
  });

  it('入力は 500 文字までで、文字数を出す', () => {
    const { type, input } = renderChat();

    expect((input as HTMLTextAreaElement).maxLength).toBe(500);
    type('あいう');
    expect(screen.getByText(/^3\/500/)).toBeTruthy();
  });

  it('直近 10 往復（19 件）だけを送る', async () => {
    let n = 0;
    fetchMock.mockImplementation(async () => respond(200, { reply: `返事${n++}` }));
    const { type, pressEnter } = renderChat();

    for (let i = 0; i < 11; i++) {
      type(`発言${i}`);
      pressEnter();
      await logFind(`返事${i}`);
    }

    const { messages } = sentBody(fetchMock, 10);
    expect(messages).toHaveLength(19);
    expect(messages[0]).toEqual({ role: 'user', content: '発言1' });
    expect(messages.at(-1)).toEqual({ role: 'user', content: '発言10' });
  });

  describe('返事を受け取れなかったとき', () => {
    it('送った発言を履歴から外して入力欄に戻し、びっくりの表情を伝える。次の送信の履歴は交互のまま', async () => {
      fetchMock.mockResolvedValueOnce(respond(502, { error: 'Failed to reply' }));
      const { type, pressEnter, input, onFace } = renderChat();

      type('こんにちは');
      pressEnter();

      expect(
        await screen.findByText('うまく話せなかったみたい。もう一度送ってみてね。')
      ).toBeTruthy();
      expect(within(screen.getByRole('list')).queryByText('こんにちは')).toBeNull();
      expect((input as HTMLTextAreaElement).value).toBe('こんにちは');
      expect(onFace).toHaveBeenLastCalledWith('chatError');

      pressEnter();
      await logFind('こんにちは！');
      expect(sentBody(fetchMock, 1)).toEqual({
        messages: [{ role: 'user', content: 'こんにちは' }],
      });
      // 送れたらエラーは消える
      expect(screen.queryByText('うまく話せなかったみたい。もう一度送ってみてね。')).toBeNull();
    });

    it('待っているあいだに打った文があれば、送れなかった発言をその前に戻す', async () => {
      let resolve: (value: unknown) => void = () => {};
      fetchMock.mockReturnValueOnce(new Promise((r) => (resolve = r)));
      const { type, pressEnter, input } = renderChat();

      type('ひとつめ');
      pressEnter();
      type('ふたつめ');
      await act(async () => resolve(respond(502, { error: 'Failed to reply' })));

      expect((input as HTMLTextAreaElement).value).toBe('ひとつめ\nふたつめ');
    });

    it('戻した文が 500 文字を超えたら、500 文字に収める（サロゲートペアを切らない）', async () => {
      let resolve: (value: unknown) => void = () => {};
      fetchMock.mockReturnValueOnce(new Promise((r) => (resolve = r)));
      const { type, pressEnter, input } = renderChat();

      const failed = 'あ'.repeat(300);
      type(failed);
      pressEnter();
      // 先頭から 500 コード単位目が 🤖 の前半（上位サロゲート）にあたる
      type(`${'い'.repeat(198)}🤖🤖`);
      await act(async () => resolve(respond(502, { error: 'Failed to reply' })));

      expect((input as HTMLTextAreaElement).value).toBe(`${failed}\n${'い'.repeat(198)}`);
    });

    it('通信エラーでも同じく知らせる', async () => {
      fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
      const { type, pressEnter } = renderChat();

      type('こんにちは');
      pressEnter();

      expect(
        await screen.findByText('うまく話せなかったみたい。もう一度送ってみてね。')
      ).toBeTruthy();
    });

    it('429 なら、少し待ってほしいと知らせる', async () => {
      fetchMock.mockResolvedValueOnce(respond(429, { error: 'Too many requests' }));
      const { type, pressEnter } = renderChat();

      type('こんにちは');
      pressEnter();

      expect(await screen.findByText(/ちょっと待ってから、また話しかけて/)).toBeTruthy();
    });

    it('500（サーバーの設定の誤り）なら、送り直しを勧めずに、また今度と知らせる', async () => {
      fetchMock.mockResolvedValueOnce(respond(500, { error: 'Server misconfiguration' }));
      const { type, pressEnter } = renderChat();

      type('こんにちは');
      pressEnter();

      expect(
        await screen.findByText('いまはお話しできないみたい。また今度話しかけてね。')
      ).toBeTruthy();
      expect(screen.getByRole('status').textContent).not.toContain('もう一度送って');
    });

    it('401 なら、今のページへ戻るログインページへのリンクを出す', async () => {
      window.history.replaceState(null, '', '/blog/?q=react');
      fetchMock.mockResolvedValueOnce(respond(401, { error: 'Unauthorized' }));
      const { type, pressEnter } = renderChat();

      type('こんにちは');
      pressEnter();

      const link = await screen.findByRole('link', { name: 'ログインページへ' });
      expect(link.getAttribute('href')).toBe(
        `/auth?callbackUrl=${encodeURIComponent('/blog/?q=react')}`
      );
      expect(screen.getByRole('status').textContent).toContain('ログインし直してください');
    });

    it('返事の形が違う（reply が無い）ときも失敗として知らせる', async () => {
      fetchMock.mockResolvedValueOnce(respond(200, { message: 'hi' }));
      const { type, pressEnter } = renderChat();

      type('こんにちは');
      pressEnter();

      expect(
        await screen.findByText('うまく話せなかったみたい。もう一度送ってみてね。')
      ).toBeTruthy();
    });
  });

  describe('閉じる', () => {
    it('Escape・閉じるボタンで onClose を呼ぶ', () => {
      const { input, onClose } = renderChat();

      fireEvent.keyDown(input, { key: 'Escape' });
      expect(onClose).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByRole('button', { name: '閉じる' }));
      expect(onClose).toHaveBeenCalledTimes(2);
    });

    it('変換中の Escape（変換の取り消し）では閉じない', () => {
      const { input, onClose } = renderChat();

      fireEvent.keyDown(input, { key: 'Escape', isComposing: true });

      expect(onClose).not.toHaveBeenCalled();
    });

    it('45 秒待っても返事が来なければ取り消し、失敗として知らせて待っている顔を終える', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try {
        fetchMock.mockImplementation(
          (_url: string, init: RequestInit) =>
            new Promise((_, reject) => {
              init.signal?.addEventListener('abort', () =>
                reject(new DOMException('The operation was aborted.', 'AbortError'))
              );
            })
        );
        const { type, pressEnter, input, onFace } = renderChat();
        type('こんにちは');
        pressEnter();
        const signal = fetchMock.mock.calls[0][1].signal as AbortSignal;

        await act(async () => vi.advanceTimersByTime(44_999));
        expect(signal.aborted).toBe(false);

        await act(async () => vi.advanceTimersByTime(1));

        expect(signal.aborted).toBe(true);
        expect(screen.getByText('うまく話せなかったみたい。もう一度送ってみてね。')).toBeTruthy();
        expect(onFace).toHaveBeenLastCalledWith('chatError');
        expect((input as HTMLTextAreaElement).value).toBe('こんにちは');
        expect(screen.queryByText('考え中…')).toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });

    it('返事を待っている途中で閉じる（アンマウント）と、取得を取り消し、エラーにしない', async () => {
      fetchMock.mockImplementation(
        (_url: string, init: RequestInit) =>
          new Promise((_, reject) => {
            init.signal?.addEventListener('abort', () =>
              reject(new DOMException('The operation was aborted.', 'AbortError'))
            );
          })
      );
      const { type, pressEnter, unmount, onFace } = renderChat();
      type('こんにちは');
      pressEnter();
      const signal = fetchMock.mock.calls[0][1].signal as AbortSignal;

      unmount();
      await act(async () => {});

      expect(signal.aborted).toBe(true);
      expect(onFace).not.toHaveBeenCalledWith('chatError');
      expect(console.warn).not.toHaveBeenCalled();
    });
  });
});
