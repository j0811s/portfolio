import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { createRef, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BUBBLE_MS } from '@/src/features/room/components/NaviBubble';
import { NaviAnchorStore } from '@/src/features/room/components/naviAnchor';
import { RoomChatLog } from '@/src/features/room/components/RoomChatLog';

/** fetch の返事（必要なところだけ） */
const respond = (status: number, body: unknown) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

/** 最後に作られた ResizeObserver のコールバック（テストが呼んで、大きさが変わったことにする） */
let resized = () => {};
/** 画面の向きの matchMedia に登録された change のコールバック */
let rotated = () => {};

const NOON = Date.parse('2026-06-01T12:00:00+09:00');
const REPLY = 'ここはぼくの部屋だよ！';

type HarnessProps = {
  onTalk: () => void;
  onFace: () => void;
  ready: boolean;
  panelOpen: boolean;
};

/** Room の代わりに、開閉の state と、フォーカスの行き先（部屋・開くボタン）だけを持つ */
function Harness({ onTalk, onFace, ready, panelOpen }: HarnessProps) {
  const [expanded, setExpanded] = useState(true);
  const [roomRef] = useState(() => createRef<HTMLElement>());
  const [logRef] = useState(() => createRef<HTMLElement>());
  const [inputRef] = useState(() => createRef<HTMLInputElement>());
  const [anchors] = useState(() => {
    const store = new NaviAnchorStore();
    store.publish({ x: 600, y: 100, size: 120, viewport: { w: 1280, h: 736 } });
    return store;
  });
  return (
    <>
      <section ref={roomRef} aria-label="部屋" tabIndex={-1} />
      <button type="button" onClick={() => inputRef.current?.focus()}>
        話す
      </button>
      <RoomChatLog
        ready={ready}
        expanded={expanded}
        onExpandedChange={setExpanded}
        onTalk={onTalk}
        onFace={onFace}
        anchors={anchors}
        panelOpen={panelOpen}
        logRef={logRef}
        inputRef={inputRef}
        roomRef={roomRef}
      />
    </>
  );
}

const setup = (props: Partial<HarnessProps> = {}) => {
  const all = { onTalk: vi.fn(), onFace: vi.fn(), ready: true, panelOpen: false, ...props };
  const { rerender } = render(<Harness {...all} />);
  return {
    ...all,
    update: (next: Partial<HarnessProps>) => rerender(<Harness {...all} {...next} />),
  };
};

const input = () => screen.getByRole('textbox', { name: 'ナビに話しかける' }) as HTMLInputElement;
const toggle = () => screen.getByRole('button', { name: 'ナビとのチャット' });
const lines = () => screen.getAllByRole('listitem').map((li) => li.textContent);
const bubble = () => document.querySelector('[data-navi-bubble]');
/** 読み上げられる文（返事・失敗） */
const spoken = () =>
  [...document.querySelectorAll('[aria-live="polite"]')].map((e) => e.textContent);

/** 打って Enter で送り、返事が届くまで進める */
const say = async (text: string) => {
  fireEvent.change(input(), { target: { value: text } });
  await act(async () => void fireEvent.keyDown(input(), { key: 'Enter' }));
};

describe('RoomChatLog', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn().mockResolvedValue(respond(200, { reply: REPLY }));
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('matchMedia', (query: string) => ({
      addEventListener: (_type: string, callback: () => void) => {
        if (query === '(orientation: portrait)') rotated = callback;
      },
      removeEventListener: vi.fn(),
    }));
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resized = callback;
        }
        observe() {}
        disconnect() {}
      }
    );
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.useFakeTimers({ now: NOON });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('名前の付いた領域に、日本時間の時刻つきで、お知らせ・ナビ・あなたの行を並べる', async () => {
    setup();
    const log = screen.getByRole('region', { name: 'ナビとのチャット' });
    expect(within(log).getByRole('list')).toBeTruthy();

    vi.setSystemTime(NOON + 5 * 60_000);
    await say('やあ');

    const [entered, greeting, you, navi] = lines();
    expect(entered).toBe('[12:00] * ナビの部屋に入りました');
    expect(greeting).toMatch(/^\[12:00\] ナビ: こんにちは/);
    expect(you).toBe('[12:05] あなた: やあ');
    expect(navi).toBe(`[12:05] ナビ: ${REPLY}`);
  });

  it('返事を待っているあいだは「考え中…」を出し、次の発言を送らない', async () => {
    let resolve: (value: unknown) => void = () => {};
    fetchMock.mockReturnValue(new Promise((r) => (resolve = r)));
    setup();

    await say('ひとつめ');
    expect(lines().at(-1)).toBe('[12:00] ナビ: 考え中…');
    await say('ふたつめ');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await act(async () => resolve(respond(200, { reply: REPLY })));
    expect(screen.queryByText(/考え中/)).toBeNull();
  });

  it('変換を確定する Enter では送らない', () => {
    setup();
    fireEvent.change(input(), { target: { value: 'やあ' } });
    fireEvent.keyDown(input(), { key: 'Enter', isComposing: true });
    fireEvent.keyDown(input(), { key: 'Enter', keyCode: 229 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('スマホの「送信」キー（form の送信）でも送る', async () => {
    setup();
    fireEvent.change(input(), { target: { value: 'やあ' } });
    await act(async () => void fireEvent.submit(input()));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('失敗したら、お知らせの行と読み上げで知らせ、発言を入力欄に戻す。ログイン切れならリンクを添える', async () => {
    fetchMock.mockResolvedValue(respond(401, { error: 'Unauthorized' }));
    setup();

    await say('やあ');

    expect(lines().at(-1)).toMatch(/^\[12:00\] \* ログイン状態を確認できませんでした/);
    expect(screen.getAllByRole('link', { name: 'ログインページへ' })).toHaveLength(1);
    expect(spoken()[1]).toMatch(/^ログイン状態を確認できませんでした/);
    expect(input().value).toBe('やあ');
  });

  it('待っているあいだに打った文は、戻した発言の後ろに空白を挟んで残す（1 行の入力欄は改行を持てない）', async () => {
    let resolve: (value: unknown) => void = () => {};
    fetchMock.mockReturnValue(new Promise((r) => (resolve = r)));
    setup();
    await say('ひとつめ');
    fireEvent.change(input(), { target: { value: 'ふたつめ' } });
    await act(async () => resolve(respond(502, {})));
    expect(input().value).toBe('ひとつめ ふたつめ');
  });

  it('入力欄を押す・打ち始める・送ると話しかけたことを伝え、フォーカスだけでは伝えない。ナビが出るまでは入力できない', async () => {
    const { onTalk, update } = setup({ ready: false });
    expect(input().disabled).toBe(true);

    update({ ready: true });
    act(() => input().focus());
    expect(onTalk).not.toHaveBeenCalled();
    fireEvent.click(input());
    expect(onTalk).toHaveBeenCalledTimes(1);
    fireEvent.change(input(), { target: { value: 'や' } });
    expect(onTalk).toHaveBeenCalledTimes(2);
    fireEvent.change(input(), { target: { value: 'やあ' } });
    expect(onTalk).toHaveBeenCalledTimes(2);
    await act(async () => void fireEvent.keyDown(input(), { key: 'Enter' }));
    expect(onTalk).toHaveBeenCalledTimes(3);
  });

  describe('頭の上の吹き出し', () => {
    it('最新の返事を出し、しばらく経つと消える。支援技術には出さない', async () => {
      setup();
      expect(bubble()).toBeNull();
      await say('やあ');

      expect(bubble()?.textContent).toBe(REPLY);
      expect(bubble()?.getAttribute('aria-hidden')).toBe('true');
      act(() => vi.advanceTimersByTime(BUBBLE_MS - 1));
      expect(bubble()).not.toBeNull();
      act(() => vi.advanceTimersByTime(1));
      expect(bubble()).toBeNull();
    });

    it('消える前に次の返事が来たら、出し直して数え直す（同じ文でも）', async () => {
      setup();
      await say('ひとつめ');
      act(() => vi.advanceTimersByTime(BUBBLE_MS - 1000));
      await say('ふたつめ');
      act(() => vi.advanceTimersByTime(BUBBLE_MS - 1));
      expect(bubble()?.textContent).toBe(REPLY);
    });

    it('パソコン・本棚の吹き出しが出ているあいだは出さない', async () => {
      const { update } = setup();
      await say('やあ');
      update({ panelOpen: true });
      expect(bubble()).toBeNull();
    });
  });

  describe('たたむ・開く', () => {
    it('ボタンでたたむと見出しだけになり、開くと話の続きがある', async () => {
      setup();
      await say('やあ');

      act(() => input().focus());
      fireEvent.click(toggle());
      expect(toggle().getAttribute('aria-expanded')).toBe('false');
      expect(screen.queryByRole('list')).toBeNull();
      expect(screen.queryByRole('textbox')).toBeNull();
      expect(document.activeElement).toBe(toggle());

      fireEvent.click(toggle());
      expect(toggle().getAttribute('aria-expanded')).toBe('true');
      expect(lines()).toContain('[12:00] あなた: やあ');
    });

    it('Escape でたたみ、入ってくる前の要素へフォーカスを戻す', () => {
      setup();
      const opener = screen.getByRole('button', { name: '話す' });
      act(() => opener.focus());
      fireEvent.click(opener);
      expect(document.activeElement).toBe(input());

      fireEvent.keyDown(input(), { key: 'Escape', isComposing: true });
      fireEvent.keyDown(input(), { key: 'Escape', keyCode: 229 });
      expect(toggle().getAttribute('aria-expanded')).toBe('true');
      fireEvent.keyDown(input(), { key: 'Escape' });
      expect(toggle().getAttribute('aria-expanded')).toBe('false');
      expect(document.activeElement).toBe(opener);
    });

    it('戻る要素が無ければ、部屋へフォーカスを移す', () => {
      setup();
      act(() => input().focus());
      fireEvent.keyDown(input(), { key: 'Escape' });
      expect(document.activeElement).toBe(screen.getByRole('region', { name: '部屋' }));
    });

    it('入ってくる前の要素が消えていたら、部屋へフォーカスを移す', () => {
      setup();
      const opener = document.createElement('button');
      document.body.append(opener);
      act(() => opener.focus());
      act(() => input().focus());
      opener.remove();
      fireEvent.keyDown(input(), { key: 'Escape' });
      expect(document.activeElement).toBe(screen.getByRole('region', { name: '部屋' }));
    });

    it('待っている途中でたたんで失敗しても、頭の上に案内を出す。送り直すと消え、前の返事は出し直さない', async () => {
      setup();
      await say('ひとつめ');
      let resolve: (value: unknown) => void = () => {};
      fetchMock.mockImplementation(() => new Promise((r) => (resolve = r)));
      await say('ふたつめ');
      expect(bubble()).toBeNull();
      fireEvent.click(toggle());
      await act(async () => resolve(respond(429, {})));
      expect(bubble()?.textContent).toMatch(/^たくさんお話ししたから/);

      fireEvent.click(toggle());
      await act(async () => void fireEvent.keyDown(input(), { key: 'Enter' }));
      expect(bubble()).toBeNull();
    });

    it('待っている途中でたたんでも取り消さず、返事を頭の上と読み上げに出す', async () => {
      let resolve: (value: unknown) => void = () => {};
      fetchMock.mockReturnValue(new Promise((r) => (resolve = r)));
      setup();
      await say('やあ');
      fireEvent.click(toggle());
      await act(async () => resolve(respond(200, { reply: REPLY })));

      expect(bubble()?.textContent).toBe(REPLY);
      expect(spoken()[0]).toBe(REPLY);
      fireEvent.click(toggle());
      expect(lines().at(-1)).toBe(`[12:00] ナビ: ${REPLY}`);
    });
  });

  describe('つかんで動かす', () => {
    /** 部屋は 1000×600。ログは右下（右端 984・下端 588）にそろい、開くと 440×200、たたむと 160×36。transform の分だけずれる */
    let roomWidth = 1000;
    /** 狭い画面で、下に案内の文が出てログの CSS の置き場所が上がった分 */
    let pushedUp = 0;
    beforeEach(() => {
      roomWidth = 1000;
      pushedUp = 0;
      HTMLElement.prototype.setPointerCapture = vi.fn();
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: HTMLElement
      ) {
        if (!this.hasAttribute('data-room-chat')) {
          return DOMRect.fromRect({ x: 0, y: 0, width: roomWidth, height: 600 });
        }
        // jsdom は 0 の y を省く（translate(24px)）
        const [x = 0, y = 0] = (this.style.transform.match(/-?[0-9.]+/g) ?? []).map(Number);
        const open = this.querySelector('[aria-expanded="true"]') !== null;
        const [width, height] = open ? [440, 200] : [160, 36];
        return DOMRect.fromRect({
          x: roomWidth - 16 - width + x,
          y: 588 - pushedUp - height + y,
          width,
          height,
        });
      });
    });

    const place = () => {
      const { left, top } = screen
        .getByRole('region', { name: 'ナビとのチャット' })
        .getBoundingClientRect();
      return { left, top };
    };
    const pointer = { pointerId: 1, isPrimary: true, button: 0, buttons: 1 };
    const drag = (dx: number, dy: number) => {
      fireEvent.pointerDown(toggle(), { ...pointer, clientX: 100, clientY: 400 });
      fireEvent.pointerMove(toggle(), { ...pointer, clientX: 100 + dx, clientY: 400 + dy });
      fireEvent.pointerUp(toggle(), { ...pointer, clientX: 100 + dx, clientY: 400 + dy });
      fireEvent.click(toggle(), { detail: 1 });
    };

    it('見出しをつかむと動き、離しても開閉しない。もう一度つかむと、置いた場所から動く', () => {
      setup();
      drag(-100, -50);
      expect(place()).toEqual({ left: 444, top: 338 });
      expect(toggle().getAttribute('aria-expanded')).toBe('true');
      drag(10, 10);
      expect(place()).toEqual({ left: 454, top: 348 });
    });

    it('部屋の外へは出ない。外まで引っぱった分は、次につかんだときに残らない', () => {
      setup();
      drag(5000, -5000);
      expect(place()).toEqual({ left: 560, top: 0 });
      drag(-10, 10);
      expect(place()).toEqual({ left: 550, top: 10 });
      drag(-5000, 5000);
      expect(place()).toEqual({ left: 0, top: 400 });
    });

    it('ほとんど動かさずに離したら、クリックとして開閉する。動かしたあとのキーボードの操作でも開閉する', () => {
      setup();
      drag(2, 2);
      expect(toggle().getAttribute('aria-expanded')).toBe('false');
      drag(100, 0);
      expect(toggle().getAttribute('aria-expanded')).toBe('false');
      fireEvent.click(toggle(), { detail: 0 });
      expect(toggle().getAttribute('aria-expanded')).toBe('true');
    });

    it('たたむと、見出しは開いていたときの左上に残る。開き直しても左上は動かず、収まらないときだけ内側へ寄る', () => {
      setup();
      fireEvent.click(toggle());
      expect(place()).toEqual({ left: 544, top: 388 });
      fireEvent.click(toggle());
      expect(place()).toEqual({ left: 544, top: 388 });

      fireEvent.click(toggle());
      drag(5000, 5000);
      expect(place()).toEqual({ left: 840, top: 564 });
      fireEvent.click(toggle(), { detail: 0 });
      expect(place()).toEqual({ left: 560, top: 400 });
      fireEvent.click(toggle(), { detail: 0 });
      expect(place()).toEqual({ left: 560, top: 400 });
    });

    it('下の案内の文が出入りしても、動かしたログの見出しは動かない', () => {
      setup();
      drag(-100, -5000);
      pushedUp = 25;
      act(() => resized());
      expect(place()).toEqual({ left: 444, top: 0 });
      pushedUp = 0;
      act(() => resized());
      expect(place()).toEqual({ left: 444, top: 0 });
    });

    it('画面の向きが変わったら、動かしたログを右下に戻す', () => {
      setup();
      drag(-5000, -5000);
      expect(place()).toEqual({ left: 0, top: 0 });
      roomWidth = 800;
      act(() => rotated());
      expect(place()).toEqual({ left: 344, top: 388 });
      fireEvent.click(toggle(), { detail: 0 });
      act(() => rotated());
      expect(place()).toEqual({ left: 624, top: 552 });
    });

    it('つかんでいる最中に向きが変わったら、続けて動かしても右下のまま。離しても開閉しない', () => {
      setup();
      fireEvent.pointerDown(toggle(), { ...pointer, clientX: 100, clientY: 400 });
      fireEvent.pointerMove(toggle(), { ...pointer, clientX: 0, clientY: 0 });
      act(() => rotated());
      expect(toggle().dataset.dragging).toBeUndefined();
      fireEvent.pointerMove(toggle(), { ...pointer, clientX: 10, clientY: 10 });
      fireEvent.pointerUp(toggle(), { ...pointer, clientX: 10, clientY: 10 });
      fireEvent.click(toggle(), { detail: 1 });
      expect(place()).toEqual({ left: 544, top: 388 });
      expect(toggle().getAttribute('aria-expanded')).toBe('true');
    });

    it('部屋が狭くなったら内側へ寄せ、広がったら置いた場所に戻す', () => {
      setup();
      drag(-100, 0);
      roomWidth = 600;
      act(() => resized());
      expect(place()).toEqual({ left: 160, top: 388 });
      roomWidth = 1000;
      act(() => resized());
      expect(place()).toEqual({ left: 444, top: 388 });
    });

    it('up を取りこぼしたら、ボタンを離した move で終える', () => {
      setup();
      fireEvent.pointerDown(toggle(), { ...pointer, clientX: 100, clientY: 400 });
      fireEvent.pointerMove(toggle(), { ...pointer, clientX: 50, clientY: 400 });
      fireEvent.pointerMove(toggle(), { ...pointer, buttons: 0, clientX: 300, clientY: 100 });
      fireEvent.pointerMove(toggle(), { ...pointer, clientX: 300, clientY: 100 });
      expect(place()).toEqual({ left: 494, top: 388 });
    });

    it('Shift+矢印キーでも動かし、部屋の矢印キーには渡さない', () => {
      setup();
      const onWindow = vi.fn();
      window.addEventListener('keydown', onWindow);
      fireEvent.keyDown(toggle(), { key: 'ArrowLeft', shiftKey: true });
      fireEvent.keyDown(toggle(), { key: 'ArrowUp', shiftKey: true });
      expect(place()).toEqual({ left: 520, top: 364 });
      expect(onWindow).not.toHaveBeenCalled();
      fireEvent.keyDown(toggle(), { key: 'ArrowRight' });
      expect(place()).toEqual({ left: 520, top: 364 });
      expect(onWindow).toHaveBeenCalledTimes(1);
      window.removeEventListener('keydown', onWindow);
    });
  });

  it('同じ文の返事が続いても、読み上げの器の中身を入れ替えて読み上げ直す。自分の発言は読み上げない', async () => {
    setup();
    await say('ひとつめ');
    const first = document.querySelector('[aria-live="polite"]')?.firstChild;
    expect(spoken()).toEqual([REPLY, '']);
    await say('ふたつめ');
    expect(spoken()).toEqual([REPLY, '']);
    expect(document.querySelector('[aria-live="polite"]')?.firstChild).not.toBe(first);
  });
});
