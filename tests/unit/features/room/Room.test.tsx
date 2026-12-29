import { act, fireEvent, render, screen } from '@testing-library/react';
import { createStore, Provider } from 'jotai';
import { Profiler } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetWarnOnce } from '@/src/features/mascot/libs/warnOnce';
import { Room } from '@/src/features/room/components/Room';
import { layoutRoom } from '@/src/features/room/libs/layout';
import { STEP_DOTS } from '@/src/features/room/libs/roomController';
import { roomScale } from '@/src/features/room/libs/roomScale';
import { themeAtom } from '@/src/features/theme';

const { create, idle, roomLight, router } = vi.hoisted(() => ({
  router: { push: vi.fn() },
  create: vi.fn(),
  /** 部屋の絵（RoomArt.lightAt）が返す、部屋のドットの明かり（null はまだ描いていない） */
  roomLight: { current: null as ((x: number, y: number) => readonly number[]) | null },
  /** whenIdle に渡されたコールバック（テストが呼んで、ブラウザが空いたことにする） */
  idle: [] as (() => void)[],
}));

vi.mock('@/src/features/mascot/renderer/RobotRenderer', () => ({ RobotRenderer: { create } }));

vi.mock('@/src/features/mascot/components/whenIdle', () => ({
  whenIdle: (callback: () => void) => {
    idle.push(callback);
    return () => {};
  },
}));

// jsdom には 2D のキャンバスが無いので、部屋の絵は描かない
vi.mock('@/src/features/room/renderer/RoomArt', () => ({
  RoomArt: class {
    draw() {}
    lightAt() {
      return roomLight.current;
    }
  },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/room/',
  useSearchParams: () => new URLSearchParams(),
}));

/** 部屋を描く範囲（CSS px）。jsdom の dpr は 1。1 ドットの大きさと部屋の位置は mountRoom と同じく roomScale で決まる */
const STAGE = { width: 1280, height: 736 };
const scale = roomScale(STAGE.width, STAGE.height, 1);
const layout = layoutRoom(scale.width, scale.height);

/** requestAnimationFrame に渡されたコールバック。frame() で 1 フレーム進める */
let frames: FrameRequestCallback[] = [];
let clock = 0;
const frame = () => {
  clock += 100;
  const queued = frames;
  frames = [];
  for (const callback of queued) callback(clock);
};

/** ブラウザが空いたことにして、RobotRenderer の import() が終わるまで待つ */
const loadNavi = async () => {
  await act(async () => {
    for (const callback of idle.splice(0)) callback();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
};

const room = () => screen.getByRole('region', { name: 'ナビの部屋' });

/** 部屋のドット（x, y）をクリックする */
const clickDot = (x: number, y: number) => {
  const stage = room().querySelector('[aria-hidden="true"]') as HTMLElement;
  fireEvent.click(stage, {
    clientX: (scale.originX + x + 0.25) * scale.dotCss,
    clientY: (scale.originY + y + 0.25) * scale.dotCss,
  });
};

describe('Room', () => {
  beforeEach(() => {
    create.mockReset();
    router.push.mockReset();
    idle.length = 0;
    frames = [];
    clock = 0;
    resetWarnOnce();
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({
        media: query,
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }))
    );
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      }
    );
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      frames.push(callback);
      return frames.length;
    });
    vi.stubGlobal('cancelAnimationFrame', () => {});
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(STAGE.width);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
      DOMRect.fromRect({ x: 0, y: 0, ...STAGE })
    );
  });

  afterEach(async () => {
    // 出る動きの先読みが、次のテストのモックに当たらないようにする
    await vi.dynamicImportSettled();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('レコード', () => {
    const resume = vi.fn(() => Promise.resolve());
    const suspend = vi.fn(() => Promise.resolve());
    const startNote = vi.fn();
    const contexts: unknown[] = [];

    beforeEach(() => {
      contexts.length = 0;
      resume.mockClear();
      suspend.mockClear();
      startNote.mockClear();
      const param = () => ({
        value: 0,
        setValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
        setTargetAtTime: vi.fn(),
      });
      const node = () => {
        const self = {
          gain: param(),
          frequency: param(),
          type: '',
          connect: (to: unknown) => to,
          disconnect: vi.fn(),
          start: startNote,
          stop: vi.fn(),
        };
        return self;
      };
      vi.stubGlobal(
        'AudioContext',
        class {
          currentTime = 0;
          state = 'running';
          destination = node();
          constructor() {
            contexts.push(this);
          }
          resume = resume;
          suspend = suspend;
          close = () => Promise.resolve();
          createGain = node;
          createOscillator = node;
          createBiquadFilter = node;
        }
      );
      create.mockReturnValue(null);
      render(<Room posts={[]} pastPosts={[]} skillGroups={[]} />);
    });

    it('押した処理の中で音を許してもらい、ボタンと Escape で止められる', () => {
      expect(contexts).toHaveLength(0);
      fireEvent.click(screen.getByRole('button', { name: 'レコードをかける' }));
      expect(contexts).toHaveLength(1);
      expect(resume).toHaveBeenCalled();
      act(frame);
      const stop = screen.getByRole('button', { name: 'レコードを止める' });
      expect(screen.getByText(/レコードが流れています/)).toBeTruthy();

      fireEvent.click(stop);
      act(frame);
      expect(screen.getByRole('button', { name: 'レコードをかける' })).toBeTruthy();

      fireEvent.click(screen.getByRole('button', { name: 'レコードをかける' }));
      act(frame);
      fireEvent.keyDown(room(), { key: 'Escape' });
      act(frame);
      expect(screen.getByRole('button', { name: 'レコードをかける' })).toBeTruthy();
    });

    it('かけているあいだだけ音を鳴らし、止めると AudioContext も休ませる', async () => {
      fireEvent.click(screen.getByRole('button', { name: 'レコードをかける' }));
      expect(startNote).not.toHaveBeenCalled();
      act(frame);
      expect(startNote).toHaveBeenCalled();
      expect(suspend).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: 'レコードを止める' }));
      act(frame);
      await vi.waitFor(() => expect(suspend).toHaveBeenCalled());
    });

    it('音を鳴らせないブラウザでは、そのことを知らせる', () => {
      vi.stubGlobal(
        'AudioContext',
        class {
          constructor() {
            throw new Error('unsupported');
          }
        }
      );
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      fireEvent.click(screen.getByRole('button', { name: 'レコードをかける' }));
      act(frame);
      expect(screen.getByText(/音を鳴らせませんでした/)).toBeTruthy();
      warn.mockRestore();
    });

    it('レコードのあとにベッドで眠ると、眠りの案内が出る', () => {
      fireEvent.click(screen.getByRole('button', { name: 'レコードをかける' }));
      act(frame);
      fireEvent.click(screen.getByRole('button', { name: 'ベッドで眠る' }));
      act(frame);
      expect(screen.getByText(/ナビは眠っています/)).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'レコードをかける' }));
      act(frame);
      expect(screen.getByText(/レコードが流れています/)).toBeTruthy();
    });

    it('別の家具を調べると止まる', () => {
      fireEvent.click(screen.getByRole('button', { name: 'レコードをかける' }));
      act(frame);
      fireEvent.click(screen.getByRole('button', { name: '本棚を眺める' }));
      act(frame);
      expect(screen.getByRole('button', { name: 'レコードをかける' })).toBeTruthy();
    });
  });

  it('ナビを描けなくても、ドアをクリックするとトップページへ移る', async () => {
    create.mockReturnValue(null);
    render(<Room posts={[]} pastPosts={[]} skillGroups={[]} />);
    await loadNavi();
    const door = layout.furniture.find((f) => f.id === 'door');
    if (!door) throw new Error('ドアが無い');
    clickDot(door.x + door.width / 2, door.y + 20);
    await act(async () => frame());
    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith('/');
  });

  describe('WebGL2 が使えない（RobotRenderer.create が null）', () => {
    beforeEach(async () => {
      create.mockReturnValue(null);
      render(<Room posts={[]} pastPosts={[]} skillGroups={[]} />);
      await loadNavi();
    });

    it('data-navi="unsupported" になり、「ナビと話す」ボタンを出さない', () => {
      expect(create).toHaveBeenCalledTimes(1);
      expect(room().dataset.navi).toBe('unsupported');
      expect(screen.queryByRole('button', { name: 'ナビと話す' })).toBeNull();
      expect(screen.getByRole('button', { name: 'パソコンをのぞく' })).toBeTruthy();
    });

    it('ナビがいるはずの場所をクリックしても話しかけず、その場所へ歩く', () => {
      // 椅子から床へ降ろしてから、立っているナビの体のところをクリックする
      fireEvent.keyDown(room(), { key: 'ArrowRight' });
      frame();
      const x = Number(room().dataset.naviX);
      expect(room().dataset.roomState).toBe('idle');

      clickDot(x + 3, layout.walkY - 10);
      frame();
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(room().dataset.roomState).toBe('idle');
      expect(Number(room().dataset.naviX)).toBe(x + 3);
    });

    it('操作のボタンにフォーカスがあっても矢印キーで 1 回 1 歩ずつ歩き、Enter はボタンに任せる', () => {
      const button = screen.getByRole('button', { name: '本棚を眺める' });
      fireEvent.keyDown(room(), { key: 'ArrowRight' });
      frame();
      const x = Number(room().dataset.naviX);

      fireEvent.keyDown(button, { key: 'ArrowRight' });
      frame();
      expect(Number(room().dataset.naviX)).toBe(x + STEP_DOTS);
      // すぐ移るときは、押しっぱなしのくり返しでは動かない
      fireEvent.keyDown(button, { key: 'ArrowRight', repeat: true });
      frame();
      expect(Number(room().dataset.naviX)).toBe(x + STEP_DOTS);
      // Enter は既定の動作（ボタンを押す）を止めない
      expect(fireEvent.keyDown(button, { key: 'Enter' })).toBe(true);
    });
  });

  it('three を読み込めなければ、1 回だけ警告して data-navi="unsupported" にする', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.doMock('@/src/features/mascot/renderer/RobotRenderer', () => {
      throw new Error('チャンクを読み込めない');
    });
    vi.resetModules();
    const { Room: FreshRoom } = await import('@/src/features/room/components/Room');
    render(<FreshRoom posts={[]} pastPosts={[]} skillGroups={[]} />);
    await loadNavi();
    // ほかのテストのために、読み込めるモックへ戻す（doUnmock だと本物の three を読み込んでしまう）
    vi.doMock('@/src/features/mascot/renderer/RobotRenderer', () => ({
      RobotRenderer: { create },
    }));

    expect(room().dataset.navi).toBe('unsupported');
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/ナビを読み込めなかった/);
    expect(screen.queryByRole('button', { name: 'ナビと話す' })).toBeNull();
  });

  it('「ナビと話す」は、ナビが出るまで押せない', async () => {
    create.mockReturnValue({
      footLine: () => 36,
      setBase: vi.fn(),
      remeasure: vi.fn(),
      start: vi.fn(),
      dispose: vi.fn(),
    });
    render(<Room posts={[]} pastPosts={[]} skillGroups={[]} />);
    const talk = () => screen.getByRole('button', { name: 'ナビと話す' }) as HTMLButtonElement;
    expect(talk().disabled).toBe(true);

    await loadNavi();
    expect(room().dataset.navi).toBe('ready');
    expect(talk().disabled).toBe(false);
  });

  it('テーマを切り替えても再レンダーせず、ナビに色を伝える', async () => {
    const setTheme = vi.fn();
    create.mockReturnValue({
      footLine: () => 36,
      setBase: vi.fn(),
      setTheme,
      remeasure: vi.fn(),
      start: vi.fn(),
      dispose: vi.fn(),
    });
    const store = createStore();
    const onRender = vi.fn();
    render(
      <Provider store={store}>
        <Profiler id="room" onRender={onRender}>
          <Room posts={[]} pastPosts={[]} skillGroups={[]} />
        </Profiler>
      </Provider>
    );
    await loadNavi();
    onRender.mockClear();

    act(() => store.set(themeAtom, 'dark'));

    expect(setTheme).toHaveBeenLastCalledWith('dark');
    expect(onRender).not.toHaveBeenCalled();
  });

  it('吹き出しを閉じてすぐ（部屋が次に進む前に）もう一度調べても、吹き出しが開く', async () => {
    create.mockReturnValue(null);
    render(<Room posts={[]} pastPosts={[]} skillGroups={[]} />);
    await loadNavi();
    fireEvent.click(screen.getByRole('button', { name: '本棚を眺める' }));
    act(() => frame());
    fireEvent.click(screen.getByRole('button', { name: '閉じる' }));
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.keyDown(room(), { key: 'ArrowUp' });
    act(() => frame());
    expect(screen.getByRole('dialog', { name: '本棚：スキル' })).toBeTruthy();
  });

  describe('チャットログ', () => {
    const toggle = () => screen.getByRole('button', { name: 'ナビとのチャット' });
    const input = () => screen.getByRole('textbox', { name: 'ナビに話しかける' });
    const talkButton = () => screen.getByRole('button', { name: 'ナビと話す' });

    /** ナビが出たところまで進める。時計は frame() で進める（操作の時刻と、部屋のループの時刻をそろえる） */
    const openRoom = async () => {
      // 昼は机、夜はベッドで始まる。机はログの下に隠れるので、昼に固定する
      vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-06-01T12:00:00+09:00'));
      vi.spyOn(performance, 'now').mockImplementation(() => clock);
      create.mockReturnValue({
        footLine: () => 36,
        setBase: vi.fn(),
        remeasure: vi.fn(),
        start: vi.fn(),
        dispose: vi.fn(),
        setPointer: vi.fn(),
      });
      render(<Room posts={[]} pastPosts={[]} skillGroups={[]} />);
      await loadNavi();
    };
    const framesUntil = (state: string) => {
      for (let i = 0; i < 100 && room().dataset.roomState !== state; i++) act(() => frame());
      expect(room().dataset.roomState).toBe(state);
    };

    it('たたんで始まり、「ナビと話す」で開いて入力欄へフォーカスを移し、ナビが話す姿になる', async () => {
      await openRoom();
      expect(toggle().getAttribute('aria-expanded')).toBe('false');

      fireEvent.click(talkButton());
      expect(toggle().getAttribute('aria-expanded')).toBe('true');
      expect(document.activeElement).toBe(input());
      framesUntil('chatting');
    });

    /** チャットログの幅を決める（ほかの要素は部屋の大きさ） */
    const setLogWidth = (width: number) => {
      const rect = HTMLElement.prototype.getBoundingClientRect as unknown as ReturnType<
        typeof vi.fn
      >;
      rect.mockImplementation(function (this: HTMLElement) {
        const isLog = this.hasAttribute('data-room-chat');
        return DOMRect.fromRect({ x: 0, y: 0, ...STAGE, width: isLog ? width : STAGE.width });
      });
    };

    it('ログが部屋の幅いっぱいに広がるなら、ナビは動かずにその場で話す', async () => {
      setLogWidth(STAGE.width);
      await openRoom();
      const seated = room().dataset.naviX;
      fireEvent.click(talkButton());
      framesUntil('chatting');
      expect(room().dataset.naviX).toBe(seated);
    });

    it('調べているあいだに入力欄を押すと、また話す。フォーカスだけでは吹き出しを閉じない', async () => {
      await openRoom();
      fireEvent.click(talkButton());
      framesUntil('chatting');
      fireEvent.click(screen.getByRole('button', { name: 'パソコンをのぞく' }));
      framesUntil('using');

      act(() => input().focus());
      act(() => frame());
      expect(room().dataset.roomState).toBe('using');
      fireEvent.click(input());
      framesUntil('chatting');
    });

    it('ログがナビを隠すなら、ナビはログの横まで出てきて話す', async () => {
      setLogWidth(456);
      await openRoom();
      const seated = Number(room().dataset.naviX);

      fireEvent.click(talkButton());
      framesUntil('chatting');

      const centerCss = (scale.originX + Number(room().dataset.naviX)) * scale.dotCss;
      expect(Number(room().dataset.naviX)).toBeGreaterThan(seated);
      // 頭の上の吹き出し（幅は 260 まで）の左半分も、ログに重ならない
      expect(centerCss - 130).toBeGreaterThanOrEqual(456);
    });

    it('開いたまま部屋を操作でき、入力欄で打つキーではナビが動かない', async () => {
      await openRoom();
      fireEvent.click(talkButton());
      framesUntil('chatting');
      const x = room().dataset.naviX;

      for (const key of ['ArrowRight', 'a', 'd', 'ArrowUp', ' ']) {
        fireEvent.keyDown(input(), { key });
        act(() => frame());
      }
      expect(room().dataset.naviX).toBe(x);
      expect(room().dataset.roomState).toBe('chatting');

      fireEvent.keyDown(room(), { key: 'ArrowRight' });
      act(() => frame());
      expect(room().dataset.roomState).toBe('stepping');
      expect(toggle().getAttribute('aria-expanded')).toBe('true');
    });

    it('Escape でたたむと、「ナビと話す」へフォーカスが戻り、ナビは話す姿をやめる', async () => {
      await openRoom();
      act(() => talkButton().focus());
      fireEvent.click(talkButton());
      framesUntil('chatting');

      fireEvent.keyDown(input(), { key: 'Escape' });
      expect(document.activeElement).toBe(talkButton());
      expect(toggle().getAttribute('aria-expanded')).toBe('false');
      framesUntil('idle');
    });

    it('ナビを描けないとわかったら外し、中にあったフォーカスは部屋へ移す', async () => {
      create.mockReturnValue(null);
      render(<Room posts={[]} pastPosts={[]} skillGroups={[]} />);
      act(() => toggle().focus());
      await loadNavi();

      expect(screen.queryByRole('region', { name: 'ナビとのチャット' })).toBeNull();
      expect(document.activeElement).toBe(room());
    });
  });

  describe('ナビに掛ける部屋の明かり', () => {
    const renderer = () => ({
      footLine: () => 36,
      setBase: vi.fn(),
      remeasure: vi.fn(),
      start: vi.fn(),
      dispose: vi.fn(),
    });
    /** レンダラーに渡した、描くたびに明かりを返す関数 */
    const lightOption = () =>
      (create.mock.calls[0][1] as { light: () => ((c: number, r: number) => unknown) | null })
        .light;
    /** ナビのキャンバスの左上（部屋のドット）。入れ物の translate から求める */
    const naviOrigin = () => {
      const navi = room().querySelector('[aria-hidden="true"] > div') as HTMLElement;
      const [left, top] = (navi.style.transform.match(/-?[\d.]+/g) ?? []).map(Number);
      return { x: left / scale.dotCss - scale.originX, y: top / scale.dotCss - scale.originY };
    };

    beforeEach(() => {
      roomLight.current = (x, y) => [x, y, 0];
      create.mockReturnValue(renderer());
    });

    afterEach(() => {
      roomLight.current = null;
      delete document.documentElement.dataset.theme;
    });

    it('ダークでは、ナビのキャンバスのドットの下にある部屋の明かりを渡す', async () => {
      document.documentElement.dataset.theme = 'dark';
      render(<Room posts={[]} pastPosts={[]} skillGroups={[]} />);
      await loadNavi();
      frame();

      const light = lightOption()();
      const origin = naviOrigin();
      expect(light).not.toBeNull();
      expect(light?.(3, 5)).toEqual([origin.x + 3, origin.y + 5, 0]);
    });

    it('ライトでは明かりを渡さない（ナビは今までどおりの明るさ）。テーマを変えると渡す', async () => {
      document.documentElement.dataset.theme = 'light';
      render(<Room posts={[]} pastPosts={[]} skillGroups={[]} />);
      await loadNavi();
      frame();
      expect(lightOption()()).toBeNull();

      await act(async () => {
        document.documentElement.dataset.theme = 'dark';
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      expect(lightOption()()).not.toBeNull();
    });
  });

  it('import() が終わる前に外れたら、レンダラーを作らず何も書かない', async () => {
    create.mockReturnValue({ dispose: vi.fn() });
    const { unmount } = render(<Room posts={[]} pastPosts={[]} skillGroups={[]} />);
    const root = room();
    expect(root.dataset.navi).toBe('loading');

    // ブラウザが空いて import() を始めた直後（終わる前）に外す
    for (const callback of idle.splice(0)) callback();
    unmount();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(create).not.toHaveBeenCalled();
    expect(root.dataset.navi).toBe('loading');
  });
});
