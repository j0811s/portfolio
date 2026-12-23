import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useMascotConversation } from '@/src/features/mascot/hooks/useMascotConversation';

/** fetch の返事（必要なところだけ） */
const respond = (status: number, body: unknown) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

/** 取り消されるまで返事をしない fetch */
const hangUntilAborted = (_url: string, init: RequestInit) =>
  new Promise((_, reject) => {
    init.signal?.addEventListener('abort', () =>
      reject(new DOMException('The operation was aborted.', 'AbortError'))
    );
  });

const setup = (restoreSeparator: '\n' | ' ' = '\n') => {
  const onFace = vi.fn();
  const hook = renderHook(() => useMascotConversation({ onFace, restoreSeparator }));
  const type = (value: string) => act(() => hook.result.current.setInput(value));
  const send = () => act(async () => void hook.result.current.send());
  return { ...hook, onFace, type, send };
};

// 欄の見た目を通した確認（Enter・読み上げ・案内の文）は MascotChat.test.tsx と RoomChatLog.test.tsx にある
describe('useMascotConversation', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn().mockResolvedValue(respond(200, { reply: 'こんにちは！' }));
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.useFakeTimers({ now: Date.parse('2026-06-01T12:00:00+09:00') });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('送ると、発言と返事を時刻つきで並べ、入力欄を空にする。時刻や番号は送らない', async () => {
    const { result, type, send, onFace } = setup();

    type('  やあ ');
    await send();

    const at = Date.parse('2026-06-01T12:00:00+09:00');
    expect(result.current.entries).toEqual([
      { id: 0, at, role: 'user', content: 'やあ' },
      { id: 1, at, role: 'assistant', content: 'こんにちは！' },
    ]);
    expect(result.current.latestReply?.id).toBe(1);
    expect(result.current.input).toBe('');
    expect(result.current.pending).toBe(false);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      messages: [{ role: 'user', content: 'やあ' }],
    });
    expect(onFace.mock.calls.flat()).toEqual(['chatWait', 'chatReply']);
  });

  it.each([
    [401, 'unauthorized'],
    [429, 'tooMany'],
    [500, 'unavailable'],
    [502, 'failed'],
  ])('%d なら失敗の理由を %s にし、発言を履歴から外して入力欄に戻す', async (status, kind) => {
    fetchMock.mockResolvedValue(respond(status, { error: 'x' }));
    const { result, type, send, onFace } = setup();

    type('やあ');
    await send();

    expect(result.current.error?.kind).toBe(kind);
    expect(result.current.entries).toEqual([]);
    expect(result.current.input).toBe('やあ');
    expect(onFace).toHaveBeenLastCalledWith('chatError');
  });

  it.each([
    ['\n', 'ひとつめ\nふたつめ'],
    [' ', 'ひとつめ ふたつめ'],
  ] as const)(
    '待っているあいだに打った文は、%j を挟んで後ろに残す',
    async (separator, restored) => {
      let resolve: (value: unknown) => void = () => {};
      fetchMock.mockReturnValue(new Promise((r) => (resolve = r)));
      const { result, type, send } = setup(separator);

      type('ひとつめ');
      await send();
      type('ふたつめ');
      await act(async () => resolve(respond(502, {})));

      expect(result.current.input).toBe(restored);
    }
  );

  it('45 秒待っても返事が来なければ、取り消して失敗にする', async () => {
    fetchMock.mockImplementation(hangUntilAborted);
    const { result, type, send } = setup();
    type('やあ');
    await send();
    expect(result.current.pending).toBe(true);

    await act(async () => vi.advanceTimersByTime(45_000));

    expect(result.current.pending).toBe(false);
    expect(result.current.error?.kind).toBe('failed');
  });

  it('外れたら待っている取得を取り消し、失敗にはしない', async () => {
    fetchMock.mockImplementation(hangUntilAborted);
    const { type, send, unmount, onFace } = setup();
    type('やあ');
    await send();

    unmount();
    await act(async () => {});

    expect((fetchMock.mock.calls[0][1].signal as AbortSignal).aborted).toBe(true);
    expect(onFace).not.toHaveBeenCalledWith('chatError');
    expect(console.warn).not.toHaveBeenCalled();
  });
});
