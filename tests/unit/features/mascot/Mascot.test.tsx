import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { createStore, Provider } from 'jotai';
import { Profiler, StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import { Mascot } from '@/src/features/mascot/components/Mascot';
import { HOME_STORAGE_KEY } from '@/src/features/mascot/libs/placement';
import type { PoseFrame } from '@/src/features/mascot/libs/pose';
import {
  OUT_MS,
  SLEEP_MS,
  TripController,
  type TripEnv,
  type TripPose,
} from '@/src/features/mascot/libs/trip';
import { resetWarnOnce } from '@/src/features/mascot/libs/warnOnce';
import type { RobotRendererOptions } from '@/src/features/mascot/renderer/RobotRenderer';
import type { Theme } from '@/src/features/theme';
import { themeAtom } from '@/src/features/theme';

const { create, nav } = vi.hoisted(() => ({
  create: vi.fn(),
  nav: { pathname: '/' },
}));

vi.mock('@/src/features/mascot/renderer/RobotRenderer', () => ({
  RobotRenderer: { create },
}));

vi.mock('next/navigation', () => ({
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(),
}));

const fakeRenderer = () => ({
  setSize: vi.fn(),
  setTheme: vi.fn(),
  setReducedMotion: vi.fn(),
  setPointer: vi.fn(),
  jump: vi.fn(),
  remeasure: vi.fn(),
  setBase: vi.fn(),
  cssSize: vi.fn(() => 80),
  centerOnScreen: vi.fn(() => ({ cx: 0, cy: 0 })),
  start: vi.fn(),
  stop: vi.fn(),
  dispose: vi.fn(),
});

const mediaQuery = (query: string) => ({
  media: query,
  matches: query === '(min-width: 768px)',
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
});

const renderMascot = (theme: Theme = 'light') => {
  const store = createStore();
  store.set(themeAtom, theme);
  const ui = () => (
    <Provider store={store}>
      <Mascot />
    </Provider>
  );
  const result = render(ui());
  return { ...result, store, rerenderMascot: () => result.rerender(ui()) };
};

/** 家で立っているときの姿 */
const homePose: TripPose = {
  state: 'home',
  x: 0,
  y: 0,
  facing: null,
  walking: false,
  struggling: false,
  asleep: false,
  lying: false,
  lookAround: false,
  face: null,
  mark: null,
};

const optionsOf = (call = 0) => create.mock.calls[call][1] as RobotRendererOptions;

/** レンダラーが描くときに渡す、キャンバスの大きさと設定 */
const FRAME: PoseFrame = { size: 80, reduced: false };

/** 直近に描いたことにした姿。envNow・tripOf は同じ姿をもう一度描く（位置や data-* を変えない） */
let lastPose: TripPose = homePose;

/**
 * レンダラーが 1 回描いたことにする。TripController.update を差し替えて pose を返させ、
 * そのとき渡された環境と、描いた TripController を返す
 */
const observeDraw = (pose: TripPose, call = 0): { env: TripEnv; trip: TripController } => {
  const seen: { env?: TripEnv; trip?: TripController } = {};
  const update = vi.spyOn(TripController.prototype, 'update').mockImplementation(function (
    this: TripController,
    _now: number,
    env: TripEnv
  ) {
    seen.env = env;
    seen.trip = this;
    return pose;
  });
  try {
    optionsOf(call).pose(performance.now(), FRAME);
  } finally {
    update.mockRestore();
  }
  lastPose = pose;
  if (!seen.env || !seen.trip) throw new Error('TripController.update が呼ばれなかった');
  return { env: seen.env, trip: seen.trip };
};

/** レンダラーが今の姿を pose にして描いたことにする（出かけている分・data-trip・data-pose を書かせる） */
const drawPose = (pose: TripPose): void => {
  observeDraw(pose);
};

/** 今の家・画面の高さなど、レンダラーが描くときに TripController へ渡す環境（直近の姿のまま描く） */
const envNow = (call = 0): TripEnv => observeDraw(lastPose, call).env;

/** そのレンダラーが描く TripController */
const tripOf = (call = 0): TripController => observeDraw(lastPose, call).trip;

/** 表情を求めた時刻と確かめる時刻をそろえる（表示時間より長く止まっても表情が切れないように） */
const freezeClock = () => vi.spyOn(performance, 'now').mockReturnValue(1000);

/** 最後に作ったレンダラーが今描く表情 */
const faceNow = () => optionsOf(create.mock.calls.length - 1).faces.current(performance.now());

const windowScrollY = Object.getOwnPropertyDescriptor(window, 'scrollY') as PropertyDescriptor;

describe('Mascot', () => {
  let renderer: ReturnType<typeof fakeRenderer>;
  let activity: MockInstance<TripController['activity']>;

  beforeEach(() => {
    lastPose = homePose;
    renderer = fakeRenderer();
    create.mockReset();
    create.mockReturnValue(renderer);
    nav.pathname = '/';
    vi.stubGlobal('matchMedia', vi.fn(mediaQuery));
    activity = vi.spyOn(TripController.prototype, 'activity');
    // jsdom の offsetWidth は 0 なので、家を画面に収める計算のために画面の幅を決める
    Object.defineProperty(document.documentElement, 'offsetWidth', {
      configurable: true,
      value: 1280,
    });
    vi.stubGlobal('innerHeight', 800);
    resetWarnOnce();
  });

  afterEach(() => {
    delete (document.documentElement as { offsetWidth?: number }).offsetWidth;
    delete (document.documentElement as { scrollHeight?: number }).scrollHeight;
    Object.defineProperty(window, 'scrollY', windowScrollY);
    localStorage.clear();
    delete document.documentElement.dataset.theme;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('aria-hidden で、フォーカスを受けない', () => {
    const { container } = renderMascot();

    expect(container.querySelector('[data-mascot]')?.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelector('canvas')?.hasAttribute('tabindex')).toBe(false);
  });

  it('レンダラーを作って描画を始め、data-state="ready" になる', () => {
    const { container } = renderMascot();

    expect(create).toHaveBeenCalledWith(
      container.querySelector('canvas'),
      expect.objectContaining({ size: 80, reducedMotion: false })
    );
    expect(renderer.start).toHaveBeenCalled();
    expect(container.querySelector('[data-mascot]')?.getAttribute('data-state')).toBe('ready');
  });

  it('WebGL が使えないと data-state="unsupported" になる', () => {
    create.mockReturnValue(null);
    const { container } = renderMascot();

    expect(container.querySelector('[data-mascot]')?.getAttribute('data-state')).toBe(
      'unsupported'
    );
  });

  it('最初のテーマの同期ではびっくりせず、その後の切り替えでびっくりする', () => {
    freezeClock();
    document.documentElement.dataset.theme = 'dark';
    const { store } = renderMascot('light');

    act(() => store.set(themeAtom, 'dark'));
    expect(faceNow()).toBe('eyes');
    expect(renderer.setTheme).toHaveBeenLastCalledWith('dark');

    act(() => store.set(themeAtom, 'light'));
    expect(faceNow()).toBe('surprise');
    expect(renderer.setTheme).toHaveBeenLastCalledWith('light');
  });

  it('テーマを切り替えても再レンダーせず、レンダラーに色を伝える', () => {
    const store = createStore();
    const onRender = vi.fn();
    render(
      <Provider store={store}>
        <Profiler id="mascot" onRender={onRender}>
          <Mascot />
        </Profiler>
      </Provider>
    );
    onRender.mockClear();

    act(() => store.set(themeAtom, 'dark'));

    expect(renderer.setTheme).toHaveBeenLastCalledWith('dark');
    expect(onRender).not.toHaveBeenCalled();
  });

  it('data-theme が dark で atom がまだ light のままマウントしても、light の色にせず、びっくりしない（StrictMode でも）', () => {
    freezeClock();
    document.documentElement.dataset.theme = 'dark';
    const store = createStore();
    store.set(themeAtom, 'light');
    render(
      <StrictMode>
        <Provider store={store}>
          <Mascot />
        </Provider>
      </StrictMode>
    );

    act(() => store.set(themeAtom, 'dark'));

    expect(faceNow()).toBe('eyes');
    expect(renderer.setTheme).not.toHaveBeenCalledWith('light');
  });

  it('data-theme が無く atom が dark のままマウントすると、dark で描き、びっくりしない（StrictMode でも）', () => {
    freezeClock();
    const store = createStore();
    store.set(themeAtom, 'dark');
    render(
      <StrictMode>
        <Provider store={store}>
          <Mascot />
        </Provider>
      </StrictMode>
    );

    // 最後に作ったレンダラーが dark で始まり、light にされていない
    const last = create.mock.calls.at(-1)?.[1] as RobotRendererOptions;
    expect(last.theme).toBe('dark');
    expect(renderer.setTheme).not.toHaveBeenCalledWith('light');
    expect(faceNow()).toBe('eyes');
  });

  it('サイト内のリンクで読み込み中の顔になり、パスが変わるとチェックの顔になる', () => {
    freezeClock();
    const { container, rerenderMascot } = renderMascot();
    const link = document.createElement('a');
    link.href = '/resume/';
    // jsdom は遷移できないため、リンク自身で止める（document の capture より後に呼ばれる）
    link.addEventListener('click', (event) => event.preventDefault());
    container.append(link);

    fireEvent.click(link, { button: 0 });
    expect(faceNow()).toBe('loading');

    nav.pathname = '/resume/';
    rerenderMascot();
    expect(faceNow()).toBe('check');
  });

  it('長いページの一番下まで読むとハートを出し、同じページでは 1 回だけ、ページを移るとまた出す', () => {
    const clock = freezeClock();
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
    Object.defineProperty(document.documentElement, 'scrollHeight', {
      configurable: true,
      value: 2000,
    });
    const { rerenderMascot } = renderMascot();
    const readToEnd = () => {
      Object.defineProperty(window, 'scrollY', { configurable: true, value: 1200 });
      fireEvent.scroll(window);
      for (const frame of frames.splice(0)) frame(0);
    };

    readToEnd();
    expect(faceNow()).toBe('heart');

    clock.mockReturnValue(10_000);
    readToEnd();
    expect(faceNow()).toBe('eyes');

    nav.pathname = '/blog/';
    rerenderMascot();
    clock.mockReturnValue(20_000);
    readToEnd();
    expect(faceNow()).toBe('heart');
  });

  it('onFaceChange で data-face が変わる', () => {
    const { container } = renderMascot();
    const options = create.mock.calls[0][1] as RobotRendererOptions;

    expect(container.querySelector('[data-mascot]')?.getAttribute('data-face')).toBe('eyes');
    act(() => options.onFaceChange('surprise'));
    expect(container.querySelector('[data-mascot]')?.getAttribute('data-face')).toBe('surprise');
  });

  it('体の範囲（キャンバスではない要素）の主ボタンを押して 4px 未満で離すと、離したときにジャンプとにっこり', () => {
    freezeClock();
    const { container } = renderMascot();
    const canvas = container.querySelector('canvas') as HTMLCanvasElement;
    const hit = container.querySelector('[data-mascot-hit]') as HTMLElement;

    // キャンバスは透明な部分のクリックを下へ通すので、キャンバス自体では反応しない
    fireEvent.pointerDown(canvas, { button: 0 });
    fireEvent.pointerUp(canvas, { button: 0 });
    expect(renderer.jump).not.toHaveBeenCalled();

    fireEvent.pointerDown(hit, { button: 2, pointerId: 1 });
    fireEvent.pointerUp(hit, { button: 2, pointerId: 1 });
    expect(renderer.jump).not.toHaveBeenCalled();

    fireEvent.pointerDown(hit, { button: 0, pointerId: 1, clientX: 50, clientY: 740 });
    // 押しただけではジャンプしない（ドラッグを始めただけでジャンプしないように）
    expect(renderer.jump).not.toHaveBeenCalled();
    fireEvent.pointerMove(hit, { pointerId: 1, buttons: 1, clientX: 53, clientY: 740 });
    fireEvent.pointerUp(hit, { pointerId: 1, clientX: 53, clientY: 740 });
    expect(renderer.jump).toHaveBeenCalledTimes(1);
    expect(faceNow()).toBe('smile');

    // 離したあとの lostpointercapture では、もう一度反応しない
    fireEvent(hit, new Event('lostpointercapture'));
    expect(renderer.jump).toHaveBeenCalledTimes(1);
  });

  it('体を押している間に触れた 2 本目の指は、動かしても離しても無視する', () => {
    freezeClock();
    const { container } = renderMascot();
    const root = container.querySelector('[data-mascot]') as HTMLElement;
    const hit = container.querySelector('[data-mascot-hit]') as HTMLElement;

    fireEvent.pointerDown(hit, { button: 0, pointerId: 1, clientX: 50, clientY: 740 });
    fireEvent.pointerDown(hit, { button: 0, pointerId: 2, clientX: 60, clientY: 740 });
    fireEvent.pointerMove(hit, { pointerId: 2, buttons: 1, clientX: 300, clientY: 400 });
    expect(root.getAttribute('data-trip')).not.toBe('held');
    fireEvent.pointerUp(hit, { pointerId: 2, clientX: 300, clientY: 400 });
    expect(renderer.jump).not.toHaveBeenCalled();

    fireEvent.pointerUp(hit, { pointerId: 1, clientX: 50, clientY: 740 });
    expect(renderer.jump).toHaveBeenCalledTimes(1);
    expect(faceNow()).toBe('smile');
  });

  it('TripController を 1 回だけ作り、StrictMode の再実行でも作り直さない', () => {
    render(
      <StrictMode>
        <Provider store={createStore()}>
          <Mascot />
        </Provider>
      </StrictMode>
    );

    expect(create).toHaveBeenCalledTimes(2);
    expect(tripOf(0)).toBeInstanceOf(TripController);
    expect(tripOf(1)).toBe(tripOf(0));
  });

  it('描くたびに、画面の幅（offsetWidth）・高さと、レンダラーのキャンバスの大きさ・動きを減らす設定を TripController に渡す', () => {
    renderMascot();
    // マウント後に画面の幅が変わっても、新しい幅を渡す（毎回読んでも、resize で覚え直してもよい）
    Object.defineProperty(document.documentElement, 'offsetWidth', {
      configurable: true,
      value: 1111,
    });
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    const update = vi.spyOn(TripController.prototype, 'update').mockReturnValue(homePose);

    optionsOf().pose(performance.now(), { size: 96, reduced: true });
    expect(update).toHaveBeenCalledTimes(1);
    expect(update.mock.calls[0][1]).toMatchObject({
      viewportW: 1111,
      viewportH: 800,
      size: 96,
      reduced: true,
    });
  });

  it('data-trip と data-pose を書く', () => {
    const { container } = renderMascot();
    const wrapper = container.querySelector('[data-mascot]') as HTMLElement;

    act(() => drawPose({ ...homePose, state: 'home', asleep: true, lying: true }));
    expect(wrapper.dataset.trip).toBe('home');
    expect(wrapper.dataset.pose).toBe('lie');

    act(() => drawPose({ ...homePose, state: 'walkOut', walking: true }));
    expect(wrapper.dataset.trip).toBe('walkOut');
    expect(wrapper.dataset.pose).toBe('walk');

    act(() => drawPose({ ...homePose, state: 'peeking' }));
    expect(wrapper.dataset.pose).toBe('stand');
  });

  it('ポインターの操作で、キャンバスの中心からの距離を activity に渡す', () => {
    renderMascot();
    renderer.centerOnScreen.mockReturnValue({ cx: 100, cy: 100 });

    fireEvent.pointerMove(window, { clientX: 100, clientY: 250 });

    expect(renderer.setPointer).toHaveBeenCalledWith(100, 250);
    expect(activity).toHaveBeenLastCalledWith(expect.any(Number), 150);
  });

  it('ポインターが一度も無いときのスクロール・キー操作では、距離を null で渡す', () => {
    renderMascot();

    fireEvent.scroll(window);
    expect(activity).toHaveBeenLastCalledWith(expect.any(Number), null);

    activity.mockClear();
    fireEvent.keyDown(window, { key: 'a' });
    expect(activity).toHaveBeenLastCalledWith(expect.any(Number), null);
  });

  it('スクロールを TripController に伝える（足踏みのため）', () => {
    const scroll = vi.spyOn(TripController.prototype, 'scroll');
    renderMascot();

    fireEvent.scroll(window);

    expect(scroll).toHaveBeenCalledTimes(1);
  });

  it('ポインターのあとのスクロールでは、最後のポインターと今の中心の距離を渡す', () => {
    renderMascot();
    renderer.centerOnScreen.mockReturnValue({ cx: 0, cy: 0 });
    fireEvent.pointerMove(window, { clientX: 30, clientY: 40 });

    // 出かけて中心が動いたあと
    renderer.centerOnScreen.mockReturnValue({ cx: 30, cy: 0 });
    fireEvent.scroll(window);

    expect(activity).toHaveBeenLastCalledWith(expect.any(Number), 40);
  });

  it('タブが見えるようになったら activity を呼び、隠れたときは呼ばない', () => {
    renderMascot();
    let visibility: DocumentVisibilityState = 'hidden';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);

    fireEvent(document, new Event('visibilitychange'));
    expect(activity).not.toHaveBeenCalled();

    visibility = 'visible';
    fireEvent(document, new Event('visibilitychange'));
    expect(activity).toHaveBeenCalledTimes(1);
  });

  it('出かけている最中に体をクリックすると、ジャンプしてにっこりする', () => {
    freezeClock();
    const { container } = renderMascot();
    const hit = container.querySelector('[data-mascot-hit]') as HTMLElement;

    act(() => drawPose({ ...homePose, state: 'walkOut', x: 200, walking: true }));
    fireEvent.pointerDown(hit, { button: 0, pointerId: 1, clientX: 230, clientY: 760 });
    fireEvent.pointerUp(hit, { pointerId: 1, clientX: 230, clientY: 760 });

    expect(renderer.jump).toHaveBeenCalledTimes(1);
    expect(faceNow()).toBe('smile');
    expect(activity).toHaveBeenCalled();
  });

  it('外れたあとは操作を伝えない', () => {
    const { unmount } = renderMascot();
    unmount();

    fireEvent.pointerMove(window, { clientX: 1, clientY: 1 });
    fireEvent(document, new Event('visibilitychange'));
    expect(activity).not.toHaveBeenCalled();
  });

  describe('フッターとの重なり', () => {
    let footer: HTMLElement;
    let footerTop: number;
    let frames: FrameRequestCallback[];
    const scrollAndFlush = () => {
      fireEvent.scroll(window);
      for (const cb of frames.splice(0)) cb(0);
    };

    beforeEach(() => {
      footerTop = 2000;
      footer = document.createElement('footer');
      footer.setAttribute('data-global-footer', '');
      footer.getBoundingClientRect = () => ({ top: footerTop }) as DOMRect;
      document.body.appendChild(footer);
      vi.stubGlobal('innerHeight', 800);
      vi.stubGlobal('devicePixelRatio', 1);
      frames = [];
      vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
        frames.push(cb);
        return frames.length;
      });
    });

    afterEach(() => {
      footer.remove();
    });

    it('家（20, 20）に置き、家にいるときも transform を translate(20px, -20px) にする', () => {
      const { container } = renderMascot();
      const wrapper = container.querySelector('[data-mascot]') as HTMLElement;
      expect(wrapper.style.transform).toBe('translate(20px, -20px)');
      expect(envNow().home).toEqual({ x: 20, y: 20 });
    });

    it('スクロールでフッターが見えたら、見えている高さだけ持ち上げて位置を測り直す', () => {
      const { container } = renderMascot();
      const wrapper = container.querySelector('[data-mascot]') as HTMLElement;

      footerTop = 650;
      scrollAndFlush();
      expect(wrapper.style.transform).toBe('translate(20px, -170px)');
      expect(renderer.remeasure).toHaveBeenCalled();

      footerTop = 900;
      scrollAndFlush();
      expect(wrapper.style.transform).toBe('translate(20px, -20px)');
    });

    it('onTrip の位置に家を足し、setBase(20, 20) を呼ぶ。フッターの持ち上げも足す', () => {
      footerTop = 760;
      const { container } = renderMascot();
      const wrapper = container.querySelector('[data-mascot]') as HTMLElement;
      renderer.remeasure.mockClear();
      renderer.setBase.mockClear();

      act(() => drawPose({ ...homePose, state: 'peeking', x: 100, y: 80 }));
      // 家 (20, 20) + 出かけている分 (100, 80) + 持ち上げ 40
      expect(wrapper.style.transform).toBe('translate(120px, -140px)');
      expect(renderer.setBase).toHaveBeenLastCalledWith(20, 20);
      // 出かけている分のずれでは測り直さない（RobotRenderer が自分で差し引く）
      expect(renderer.remeasure).not.toHaveBeenCalled();

      act(() => drawPose(homePose));
      expect(wrapper.style.transform).toBe('translate(20px, -60px)');
    });

    it('左へ出かける（x が負）ときも家に足し、setBase(20, 20) を呼ぶ', () => {
      const { container } = renderMascot();
      const wrapper = container.querySelector('[data-mascot]') as HTMLElement;
      renderer.setBase.mockClear();

      act(() => drawPose({ ...homePose, state: 'peeking', x: -50 }));
      expect(wrapper.style.transform).toBe('translate(-30px, -20px)');
      expect(renderer.setBase).toHaveBeenLastCalledWith(20, 20);
    });

    it('位置を整数のデバイスピクセルに丸める', () => {
      vi.stubGlobal('devicePixelRatio', 1.25);
      const { container } = renderMascot();
      const wrapper = container.querySelector('[data-mascot]') as HTMLElement;

      act(() => drawPose({ ...homePose, state: 'walkOut', x: 2, walking: true }));
      // 22px は 27.5 デバイスピクセル → 28 デバイスピクセル（22.4px）。y の 20px は 25 デバイスピクセルちょうど
      expect(wrapper.style.transform).toBe('translate(22.4px, -20px)');

      act(() => drawPose(homePose));
      expect(wrapper.style.transform).toBe('translate(20px, -20px)');
    });

    it('ページの高さが変わったとき（ResizeObserver）も計算し直し、アンマウントで見張りをやめる', () => {
      let notify: () => void = () => {};
      const disconnect = vi.fn();
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(cb: () => void) {
            notify = cb;
          }
          observe = vi.fn();
          disconnect = disconnect;
        }
      );
      const { container, unmount } = renderMascot();
      const wrapper = container.querySelector('[data-mascot]') as HTMLElement;

      footerTop = 760;
      act(() => notify());
      expect(wrapper.style.transform).toBe('translate(20px, -60px)');

      unmount();
      expect(disconnect).toHaveBeenCalled();
    });

    it('画面の大きさが変わったときも計算し直す', () => {
      const { container } = renderMascot();
      const wrapper = container.querySelector('[data-mascot]') as HTMLElement;

      footerTop = 700;
      fireEvent(window, new Event('resize'));
      expect(wrapper.style.transform).toBe('translate(20px, -120px)');
    });
  });

  describe('ドラッグと家', () => {
    /** 待っている rAF（cancelAnimationFrame で消える） */
    let frames: Map<number, FrameRequestCallback>;
    let nextFrame: number;
    let hold: MockInstance<TripController['hold']>;
    let place: MockInstance<TripController['place']>;
    /** performance.now() の値。投げの速さは離す直前 100ms の動きで決まるので、テストで時刻を進める */
    let now: number;
    const flushFrames = () => {
      const pending = [...frames.values()];
      frames.clear();
      for (const cb of pending) cb(0);
    };
    const parts = () => {
      const { container } = renderMascot();
      return {
        wrapper: container.querySelector('[data-mascot]') as HTMLElement,
        hit: container.querySelector('[data-mascot-hit]') as HTMLElement,
      };
    };
    /** 押して、(dx, dy) だけ動かす（クライアント座標。dy が負なら上へ） */
    const grabAndMove = (hit: HTMLElement, from: [number, number], dx: number, dy: number) => {
      fireEvent.pointerDown(hit, { button: 0, pointerId: 1, clientX: from[0], clientY: from[1] });
      fireEvent.pointerMove(hit, {
        pointerId: 1,
        buttons: 1,
        clientX: from[0] + dx,
        clientY: from[1] + dy,
      });
      // 動かしてから 200ms 止める（離す直前 100ms に動きが無いので、離すと投げずに置く）
      now += 200;
    };

    beforeEach(() => {
      now = 1000;
      vi.spyOn(performance, 'now').mockImplementation(() => now);
      vi.stubGlobal('devicePixelRatio', 1);
      frames = new Map();
      nextFrame = 0;
      vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
        nextFrame += 1;
        frames.set(nextFrame, cb);
        return nextFrame;
      });
      vi.stubGlobal(
        'cancelAnimationFrame',
        vi.fn((id: number) => frames.delete(id))
      );
      hold = vi.spyOn(TripController.prototype, 'hold');
      place = vi.spyOn(TripController.prototype, 'place');
    });

    it('体の pointerdown で setPointerCapture を呼ぶ', () => {
      const { hit } = parts();
      const capture = vi.fn();
      hit.setPointerCapture = capture;

      fireEvent.pointerDown(hit, { button: 0, pointerId: 7, clientX: 50, clientY: 740 });

      expect(capture).toHaveBeenCalledWith(7);
    });

    it('4px 以上動くと 1 回だけ hold し、data-trip="held" になり、次の rAF でポインターに付いてくる', () => {
      const { wrapper, hit } = parts();
      renderer.setBase.mockClear();

      grabAndMove(hit, [50, 740], 100, -100);
      fireEvent.pointerMove(hit, { pointerId: 1, buttons: 1, clientX: 160, clientY: 630 });

      expect(hold).toHaveBeenCalledTimes(1);
      expect(wrapper.dataset.trip).toBe('held');
      // held の姿（歩く足）に合わせて data-pose もすぐ書く
      expect(wrapper.dataset.pose).toBe('walk');
      // 位置は rAF でまとめて書く
      flushFrames();
      // 家 (20, 20) + 動いた分 (110, 110)
      expect(wrapper.style.transform).toBe('translate(130px, -130px)');
      expect(renderer.setBase).toHaveBeenLastCalledWith(130, 130);
      expect(renderer.jump).not.toHaveBeenCalled();
    });

    it('ドラッグ中は描画の onTrip で位置を上書きしない（書くのはドラッグの rAF だけ）', () => {
      const { wrapper, hit } = parts();
      grabAndMove(hit, [50, 740], 100, -100);

      // rAF の前に描画が来ても、位置は書かない
      act(() => drawPose({ ...homePose, state: 'held', x: 500, y: 30 }));
      expect(wrapper.style.transform).toBe('translate(20px, -20px)');

      flushFrames();
      expect(wrapper.style.transform).toBe('translate(120px, -120px)');
    });

    it('押してから 4px 動くまでにマスコットが動いたら、ドラッグの始まりで今の位置からつまみ直す', () => {
      const { wrapper, hit } = parts();
      act(() => drawPose({ ...homePose, state: 'peeking', x: 1210 }));
      fireEvent.pointerDown(hit, { button: 0, pointerId: 1, clientX: 1250, clientY: 740 });
      // 押した操作で引っ込み始めた（家 20 + 1000）
      act(() => drawPose({ ...homePose, state: 'caught', x: 1000 }));

      fireEvent.pointerMove(hit, { pointerId: 1, buttons: 1, clientX: 1150, clientY: 740 });
      flushFrames();
      // 押したときの位置（1230）ではなく、今見えている位置（1020）から動いた分（−100）だけ動く
      expect(wrapper.style.transform).toBe('translate(920px, -20px)');

      fireEvent.pointerMove(hit, { pointerId: 1, buttons: 1, clientX: 1100, clientY: 740 });
      flushFrames();
      expect(wrapper.style.transform).toBe('translate(870px, -20px)');
    });

    it('体をつかめなくても（setPointerCapture が投げる）、体の外で離せば家が決まる', () => {
      const { wrapper, hit } = parts();
      hit.setPointerCapture = () => {
        throw new DOMException('not active', 'InvalidStateError');
      };
      grabAndMove(hit, [50, 740], 100, -100);

      fireEvent.pointerMove(window, { pointerId: 1, buttons: 1, clientX: 250, clientY: 540 });
      fireEvent.pointerUp(window, { pointerId: 1, clientX: 250, clientY: 540 });

      expect(place).toHaveBeenCalledTimes(1);
      expect(envNow().home).toEqual({ x: 220, y: 220 });
      expect(wrapper.dataset.trip).toBe('home');
    });

    it('離したらすぐに data-trip を home にする（held のカーソルを残さない）', () => {
      const { wrapper, hit } = parts();
      grabAndMove(hit, [50, 740], 100, -100);
      expect(wrapper.dataset.trip).toBe('held');

      fireEvent.pointerUp(hit, { pointerId: 1, clientX: 150, clientY: 640 });

      expect(wrapper.dataset.trip).toBe('home');
    });

    it('キャンバスの CSS の大きさが名目と違う（dpr 1.25 で 96px）ときは、その大きさで画面と PageTop の内側に収める', () => {
      renderer.cssSize.mockReturnValue(96);
      localStorage.setItem(HOME_STORAGE_KEY, JSON.stringify({ v: 1, xRate: 1, y: 20 }));
      const { hit } = parts();
      const fits = ({ x, y }: { x: number; y: number }) => {
        expect(x + 96).toBeLessThanOrEqual(1280);
        // PageTop（右・下から 12〜76px）に重ならない
        const overlaps = x + 96 > 1280 - 76 && x < 1280 - 12 && y + 96 > 12 && y < 76;
        expect(overlaps).toBe(false);
      };

      // 右端に保存した家: 1 × (1280 − 96) = 1184 で、PageTop の上へ押し出す
      expect(envNow().home).toEqual({ x: 1184, y: 76 });
      fits(envNow().home);

      // 右下の隅へ置いても同じ
      grabAndMove(hit, [1220, 680], 60, 100);
      fireEvent.pointerUp(hit, { pointerId: 1, clientX: 1280, clientY: 780 });
      // 隅 (1184, 0) は左へ 76px・上へ 76px で同じなので左へ（1204 − 96）
      expect(envNow().home).toEqual({ x: 1108, y: 0 });
      fits(envNow().home);
    });

    it('devicePixelRatio が変わると、新しいキャンバスの大きさで家を収め直す', () => {
      localStorage.setItem(HOME_STORAGE_KEY, JSON.stringify({ v: 1, xRate: 0.5, y: 100 }));
      parts();
      expect(envNow().home).toEqual({ x: 600, y: 100 });

      renderer.cssSize.mockReturnValue(96);
      const matchMedia = window.matchMedia as unknown as ReturnType<typeof vi.fn>;
      const dpr = matchMedia.mock.results
        .map((r) => r.value as ReturnType<typeof mediaQuery>)
        .find((q) => q.media.startsWith('(resolution:'));
      if (!dpr) throw new Error('dpr query not found');
      act(() => (dpr.addEventListener.mock.calls[0][1] as () => void)());

      // 0.5 × (1280 − 96)
      expect(envNow().home).toEqual({ x: 592, y: 100 });
    });

    it('離すと、画面に収めた位置が家になって保存し、place を呼ぶ', () => {
      const { wrapper, hit } = parts();
      grabAndMove(hit, [50, 740], 100, -100);
      flushFrames();
      renderer.setBase.mockClear();

      fireEvent.pointerUp(hit, { pointerId: 1, clientX: 150, clientY: 640 });

      expect(place).toHaveBeenCalledTimes(1);
      expect(envNow().home).toEqual({ x: 120, y: 120 });
      expect(wrapper.style.transform).toBe('translate(120px, -120px)');
      expect(renderer.setBase).toHaveBeenLastCalledWith(120, 120);
      // 横は動ける幅（1280 − 80）に対する割合
      expect(JSON.parse(localStorage.getItem(HOME_STORAGE_KEY) ?? 'null')).toEqual({
        v: 1,
        xRate: 0.1,
        y: 120,
      });
      expect(renderer.jump).not.toHaveBeenCalled();
    });

    it('PageTop の位置で離すと、重ならない位置へ押し出す', () => {
      const { wrapper, hit } = parts();
      // 家 (20, 20) から右へ 1180px → (1200, 20)。上へ 56px 出すほうが左へ 76px より近い
      grabAndMove(hit, [50, 740], 1180, 0);
      fireEvent.pointerUp(hit, { pointerId: 1, clientX: 1230, clientY: 740 });

      expect(envNow().home).toEqual({ x: 1200, y: 76 });
      expect(wrapper.style.transform).toBe('translate(1200px, -76px)');
    });

    it('pointercancel・lostpointercapture でも、その位置で家が決まる', () => {
      const { hit } = parts();
      grabAndMove(hit, [50, 740], 100, -100);
      fireEvent.pointerCancel(hit, { pointerId: 1 });
      expect(place).toHaveBeenCalledTimes(1);
      expect(envNow().home).toEqual({ x: 120, y: 120 });

      grabAndMove(hit, [150, 640], 100, 0);
      fireEvent(hit, new PointerEvent('lostpointercapture', { pointerId: 1 }));
      expect(place).toHaveBeenCalledTimes(2);
      expect(envNow().home).toEqual({ x: 220, y: 120 });
      // タップとしては扱わない
      expect(renderer.jump).not.toHaveBeenCalled();
    });

    it('4px 未満で pointercancel したときは、反応も家の変更もしない', () => {
      const { hit } = parts();
      grabAndMove(hit, [50, 740], 2, 0);
      fireEvent.pointerCancel(hit, { pointerId: 1 });

      expect(renderer.jump).not.toHaveBeenCalled();
      expect(place).not.toHaveBeenCalled();
      expect(localStorage.getItem(HOME_STORAGE_KEY)).toBeNull();
    });

    it('覗いているときにつまむと、家へ飛ばずに今の位置から動く', () => {
      const { wrapper, hit } = parts();
      act(() => drawPose({ ...homePose, state: 'peeking', x: 1210 }));

      grabAndMove(hit, [1250, 740], -100, 0);
      flushFrames();

      // 家 20 + 覗いている分 1210 − 100
      expect(wrapper.style.transform).toBe('translate(1130px, -20px)');
    });

    it('ドラッグ中はフッターの持ち上げを足さず、つまんだときの見た目の位置から動く', () => {
      const footer = document.createElement('footer');
      footer.setAttribute('data-global-footer', '');
      let footerTop = 760;
      footer.getBoundingClientRect = () => ({ top: footerTop }) as DOMRect;
      document.body.appendChild(footer);
      try {
        const { wrapper, hit } = parts();
        // 持ち上げ 40px
        expect(wrapper.style.transform).toBe('translate(20px, -60px)');

        grabAndMove(hit, [50, 700], 100, 0);
        flushFrames();
        expect(wrapper.style.transform).toBe('translate(120px, -60px)');

        // ドラッグ中にフッターが動いても持ち上げない
        footerTop = 600;
        fireEvent.scroll(window);
        flushFrames();
        expect(wrapper.style.transform).toBe('translate(120px, -60px)');
      } finally {
        footer.remove();
      }
    });

    it('ドラッグ中は window の操作で activity を呼ばない', () => {
      const { hit } = parts();
      grabAndMove(hit, [50, 740], 100, -100);
      activity.mockClear();

      fireEvent.pointerMove(window, { clientX: 300, clientY: 300 });

      expect(activity).not.toHaveBeenCalled();
      expect(renderer.setPointer).toHaveBeenLastCalledWith(300, 300);
    });

    it('マウント時に保存した家を使う', () => {
      localStorage.setItem(HOME_STORAGE_KEY, JSON.stringify({ v: 1, xRate: 0.5, y: 100 }));
      const { wrapper } = parts();

      expect(envNow().home).toEqual({ x: 600, y: 100 });
      expect(wrapper.style.transform).toBe('translate(600px, -100px)');
    });

    it('localStorage が例外を投げても既定の家で表示し、置くのも止まらない。警告は読み・書きそれぞれ 1 回だけ', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('denied');
      });
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('denied');
      });
      const { wrapper, hit } = parts();
      expect(wrapper.style.transform).toBe('translate(20px, -20px)');

      grabAndMove(hit, [50, 740], 100, -100);
      fireEvent.pointerUp(hit, { pointerId: 1 });

      expect(place).toHaveBeenCalledTimes(1);
      expect(envNow().home).toEqual({ x: 120, y: 120 });

      // もう一度置いても、保存の警告は増えない
      grabAndMove(hit, [150, 640], 100, 0);
      fireEvent.pointerUp(hit, { pointerId: 1 });
      expect(place).toHaveBeenCalledTimes(2);
      expect(warn).toHaveBeenCalledTimes(2);
      expect(warn).toHaveBeenCalledWith('[mascot] 保存した家を読めませんでした: Error: denied');
      expect(warn).toHaveBeenCalledWith('[mascot] 家を保存できませんでした: Error: denied');
    });

    it('ボタンを離した move（up を取りこぼした）は、離したものとして終える', () => {
      const { wrapper, hit } = parts();
      grabAndMove(hit, [50, 740], 100, -100);

      // ウィンドウの外で離して戻ってきた: buttons が 0
      fireEvent.pointerMove(window, { pointerId: 1, buttons: 0, clientX: 300, clientY: 300 });

      expect(place).toHaveBeenCalledTimes(1);
      expect(envNow().home).toEqual({ x: 120, y: 120 });
      expect(wrapper.dataset.trip).toBe('home');

      // そのあとは付いてこず、次のクリックで置き直さない
      fireEvent.pointerMove(window, { pointerId: 1, buttons: 0, clientX: 600, clientY: 300 });
      fireEvent.pointerUp(window, { pointerId: 1, clientX: 600, clientY: 300 });
      flushFrames();
      expect(place).toHaveBeenCalledTimes(1);
      expect(wrapper.style.transform).toBe('translate(120px, -120px)');
    });

    it('4px 未満でボタンを離した move は、何もせずに終える（タップにしない）', () => {
      const { hit } = parts();
      fireEvent.pointerDown(hit, { button: 0, pointerId: 1, clientX: 50, clientY: 740 });

      fireEvent.pointerMove(window, { pointerId: 1, buttons: 0, clientX: 52, clientY: 740 });
      fireEvent.pointerUp(window, { pointerId: 1, clientX: 52, clientY: 740 });

      expect(renderer.jump).not.toHaveBeenCalled();
      expect(place).not.toHaveBeenCalled();
    });

    it('ドラッグの途中で外れると、保存せずに place で held を終える', () => {
      const setItem = vi.spyOn(Storage.prototype, 'setItem');
      const { container, unmount } = renderMascot();
      const hit = container.querySelector('[data-mascot-hit]') as HTMLElement;
      grabAndMove(hit, [50, 740], 100, -100);

      unmount();

      expect(place).toHaveBeenCalledTimes(1);
      expect(setItem).not.toHaveBeenCalled();
    });

    it('setPointerCapture の DOMException 以外の例外は握らない', () => {
      const { hit } = parts();
      const bug = new TypeError('bug');
      hit.setPointerCapture = () => {
        throw bug;
      };
      const errors: unknown[] = [];
      const onError = (event: ErrorEvent) => {
        errors.push(event.error);
        // jsdom がコンソールへ出さないように
        event.preventDefault();
      };
      window.addEventListener('error', onError);
      try {
        fireEvent.pointerDown(hit, { button: 0, pointerId: 1, clientX: 50, clientY: 740 });
      } finally {
        window.removeEventListener('error', onError);
      }

      expect(errors).toEqual([bug]);
    });

    describe('投げ', () => {
      let throwSpy: MockInstance<TripController['throw']>;
      /** 押して、50ms で (dx, dy) だけ払い、すぐに離す（クライアント座標。dy が負なら上へ） */
      const fling = (hit: HTMLElement, from: [number, number], dx: number, dy: number) => {
        fireEvent.pointerDown(hit, { button: 0, pointerId: 1, clientX: from[0], clientY: from[1] });
        now += 50;
        fireEvent.pointerMove(hit, {
          pointerId: 1,
          buttons: 1,
          clientX: from[0] + dx,
          clientY: from[1] + dy,
        });
        fireEvent.pointerUp(hit, { pointerId: 1, clientX: from[0] + dx, clientY: from[1] + dy });
      };
      /** 16ms ずつ時刻を進めて rAF を回す。place が呼ばれたら止める */
      const slideUntilPlaced = (maxFrames = 1000) => {
        for (let i = 0; i < maxFrames && place.mock.calls.length === 0; i += 1) {
          now += 16;
          flushFrames();
        }
      };
      /** transform の translate(x, y) を数で読む */
      const translateOf = (wrapper: HTMLElement) => {
        const match = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(wrapper.style.transform);
        if (!match) throw new Error(`not a translate: ${wrapper.style.transform}`);
        return { x: Number(match[1]), y: Number(match[2]) };
      };

      beforeEach(() => {
        throwSpy = vi.spyOn(TripController.prototype, 'throw');
      });

      it('速く払って離すと throw を呼んで thrown になり、rAF ごとに位置が動く', () => {
        const { wrapper, hit } = parts();
        // 家 (20, 20) から右上へ 200px・100px
        fling(hit, [50, 740], 200, -100);

        expect(throwSpy).toHaveBeenCalledTimes(1);
        expect(wrapper.dataset.trip).toBe('thrown');
        expect(place).not.toHaveBeenCalled();
        const released = wrapper.style.transform;

        now += 16;
        flushFrames();
        const first = wrapper.style.transform;
        expect(first).not.toBe(released);
        now += 16;
        flushFrames();
        expect(wrapper.style.transform).not.toBe(first);
        // 描画の onTrip（thrown のずれは 0）で家へ戻さない
        const sliding = wrapper.style.transform;
        act(() => drawPose({ ...homePose, state: 'thrown' }));
        expect(wrapper.style.transform).toBe(sliding);
      });

      it('止まると、画面の内側に収めた位置を家にして保存し、place を呼ぶ', () => {
        const { wrapper, hit } = parts();
        fling(hit, [50, 740], 200, -100);

        slideUntilPlaced();

        expect(place).toHaveBeenCalledTimes(1);
        const home = envNow().home;
        expect(home.x).toBeGreaterThanOrEqual(0);
        expect(home.x).toBeLessThanOrEqual(1280 - 80);
        expect(home.y).toBeGreaterThanOrEqual(0);
        expect(home.y).toBeLessThanOrEqual(800 - 80);
        // 右上へ滑った
        expect(home.x).toBeGreaterThan(220);
        // 書く位置は整数のデバイスピクセルに丸める（dpr 1）
        expect(translateOf(wrapper)).toEqual({ x: Math.round(home.x), y: -Math.round(home.y) });
        expect(localStorage.getItem(HOME_STORAGE_KEY)).not.toBeNull();
        // 止まったあとは rAF を回さない
        expect(frames.size).toBe(0);
      });

      it('端に強くぶつかってから止まると、目を回す（place に dizzy: true）', () => {
        // 家 (600, 100) から左へ速く払う: 400px の位置から 3000px/秒で滑り、左の端に約 1800px/秒でぶつかる
        localStorage.setItem(HOME_STORAGE_KEY, JSON.stringify({ v: 1, xRate: 0.5, y: 100 }));
        const { wrapper, hit } = parts();
        fling(hit, [640, 660], -200, 0);

        slideUntilPlaced();

        expect(place).toHaveBeenCalledWith(expect.any(Number), { dizzy: true });
        expect(wrapper.dataset.trip).toBe('dizzy');
      });

      it('上へ投げても、滑っている間もヘッダーの裏に入らず、ヘッダーの下端で跳ね返る', () => {
        const header = document.createElement('header');
        header.setAttribute('data-global-header', '');
        header.getBoundingClientRect = () => ({ bottom: 72 }) as DOMRect;
        document.body.append(header);
        try {
          const { wrapper, hit } = parts();
          // 上へ 3000px/秒（上限）で払う。上端（800 − 72 − 80 = 648）に強くぶつかる
          fling(hit, [50, 740], 0, -200);
          expect(throwSpy).toHaveBeenCalledTimes(1);

          const ys: number[] = [];
          for (let i = 0; i < 1000 && place.mock.calls.length === 0; i += 1) {
            now += 16;
            flushFrames();
            ys.push(-translateOf(wrapper).y);
          }

          expect(Math.max(...ys)).toBeLessThanOrEqual(648);
          expect(envNow().home.y).toBeLessThanOrEqual(648);
          expect(place).toHaveBeenCalledWith(expect.any(Number), { dizzy: true });
        } finally {
          header.remove();
        }
      });

      it('端にぶつからずに止まると、目を回さない', () => {
        const { wrapper, hit } = parts();
        // 右へ 320px/秒（約 100px 滑る）
        fling(hit, [50, 740], 16, 0);

        expect(throwSpy).toHaveBeenCalledTimes(1);
        slideUntilPlaced();

        expect(place).toHaveBeenCalledWith(expect.any(Number), { dizzy: false });
        expect(wrapper.dataset.trip).toBe('home');
      });

      it('動きを減らす設定では、速く払っても滑らずに離した位置へ置く', () => {
        vi.stubGlobal(
          'matchMedia',
          vi.fn((query: string) => ({
            ...mediaQuery(query),
            matches: query === '(min-width: 768px)' || query === '(prefers-reduced-motion: reduce)',
          }))
        );
        const { wrapper, hit } = parts();
        fling(hit, [50, 740], 200, -100);

        expect(throwSpy).not.toHaveBeenCalled();
        expect(place).toHaveBeenCalledTimes(1);
        expect(place).toHaveBeenCalledWith(expect.any(Number), { dizzy: false });
        expect(envNow().home).toEqual({ x: 220, y: 120 });
        expect(wrapper.dataset.trip).toBe('home');
      });

      it('滑っている最中に体を押すと、その場でつかみ直して held になり、動かすと付いてくる', () => {
        const { wrapper, hit } = parts();
        fling(hit, [50, 740], 200, -100);
        now += 16;
        flushFrames();
        const sliding = translateOf(wrapper);
        hold.mockClear();

        fireEvent.pointerDown(hit, { button: 0, pointerId: 2, clientX: 400, clientY: 400 });
        expect(hold).toHaveBeenCalledTimes(1);
        expect(wrapper.dataset.trip).toBe('held');
        // 押しただけでは動かない（滑りは止まる）
        now += 16;
        flushFrames();
        expect(translateOf(wrapper)).toEqual(sliding);

        fireEvent.pointerMove(hit, { pointerId: 2, buttons: 1, clientX: 410, clientY: 400 });
        flushFrames();
        expect(translateOf(wrapper)).toEqual({ x: sliding.x + 10, y: sliding.y });
        expect(place).not.toHaveBeenCalled();
      });

      it('滑っている最中に体をタップすると、ジャンプせずにその場で止まって家になる', () => {
        const { wrapper, hit } = parts();
        fling(hit, [50, 740], 200, -100);
        now += 16;
        flushFrames();
        const sliding = translateOf(wrapper);

        fireEvent.pointerDown(hit, { button: 0, pointerId: 2, clientX: 400, clientY: 400 });
        fireEvent.pointerUp(hit, { pointerId: 2, clientX: 400, clientY: 400 });

        expect(renderer.jump).not.toHaveBeenCalled();
        expect(place).toHaveBeenCalledWith(expect.any(Number), { dizzy: false });
        expect(wrapper.dataset.trip).toBe('home');
        expect(translateOf(wrapper)).toEqual(sliding);
        expect(localStorage.getItem(HOME_STORAGE_KEY)).not.toBeNull();
      });

      it('滑っている間はフッターの持ち上げを足さない', () => {
        const footer = document.createElement('footer');
        footer.setAttribute('data-global-footer', '');
        footer.getBoundingClientRect = () => ({ top: 760 }) as DOMRect;
        document.body.appendChild(footer);
        try {
          const { wrapper, hit } = parts();
          // 持ち上げ 40px
          expect(wrapper.style.transform).toBe('translate(20px, -60px)');
          // 右へだけ払う（高さは見た目のまま 60px）
          fling(hit, [50, 700], 200, 0);
          now += 16;
          flushFrames();
          fireEvent.scroll(window);
          expect(translateOf(wrapper).y).toBe(-60);
          expect(translateOf(wrapper).x).toBeGreaterThan(220);
          // RobotRenderer には持ち上げの分を引いて伝える（ドラッグ中と同じ）
          expect(renderer.setBase).toHaveBeenLastCalledWith(expect.any(Number), 20);
        } finally {
          footer.remove();
        }
      });

      it('滑っている途中で外れると、rAF を止めて、保存せずに place で終える', () => {
        const setItem = vi.spyOn(Storage.prototype, 'setItem');
        const { container, unmount } = renderMascot();
        const hit = container.querySelector('[data-mascot-hit]') as HTMLElement;
        fling(hit, [50, 740], 200, -100);
        const cancel = window.cancelAnimationFrame as unknown as ReturnType<typeof vi.fn>;
        cancel.mockClear();

        unmount();

        expect(place).toHaveBeenCalledTimes(1);
        expect(setItem).not.toHaveBeenCalled();
        expect(cancel).toHaveBeenCalled();
      });

      it('滑っている途中で動きを減らす設定になると、その場で止めて家にし、目を回さない', () => {
        // 左の端へ強くぶつかる投げ（そのままなら目を回す）
        localStorage.setItem(HOME_STORAGE_KEY, JSON.stringify({ v: 1, xRate: 0.5, y: 100 }));
        const { wrapper, hit } = parts();
        fling(hit, [640, 660], -200, 0);
        now += 16;
        flushFrames();
        const sliding = translateOf(wrapper);

        const matchMedia = window.matchMedia as unknown as ReturnType<typeof vi.fn>;
        const reduced = matchMedia.mock.results
          .map((r) => r.value as ReturnType<typeof mediaQuery>)
          .find((q) => q.media === '(prefers-reduced-motion: reduce)');
        if (!reduced) throw new Error('reduced-motion query not found');
        reduced.matches = true;
        now += 16;
        flushFrames();

        expect(place).toHaveBeenCalledTimes(1);
        expect(place).toHaveBeenCalledWith(expect.any(Number), { dizzy: false });
        expect(wrapper.dataset.trip).toBe('home');
        expect(translateOf(wrapper)).toEqual(sliding);
        expect(frames.size).toBe(0);
      });

      it('滑っている最中につかみ直してから外れると、place を 1 回だけ呼び、保存せず、あとの pointerup も何もしない', () => {
        const setItem = vi.spyOn(Storage.prototype, 'setItem');
        const { container, unmount } = renderMascot();
        const hit = container.querySelector('[data-mascot-hit]') as HTMLElement;
        fling(hit, [50, 740], 200, -100);
        now += 16;
        flushFrames();
        fireEvent.pointerDown(hit, { button: 0, pointerId: 2, clientX: 400, clientY: 400 });
        place.mockClear();

        unmount();
        fireEvent.pointerUp(window, { pointerId: 2, clientX: 400, clientY: 400 });
        flushFrames();

        expect(place).toHaveBeenCalledTimes(1);
        expect(setItem).not.toHaveBeenCalled();
        expect(renderer.jump).not.toHaveBeenCalled();
      });

      it('置いたら data-pose を stand に戻す', () => {
        const { wrapper, hit } = parts();
        fling(hit, [50, 740], 200, -100);
        fireEvent.pointerDown(hit, { button: 0, pointerId: 2, clientX: 400, clientY: 400 });
        expect(wrapper.dataset.pose).toBe('walk');

        fireEvent.pointerUp(hit, { pointerId: 2, clientX: 400, clientY: 400 });

        expect(wrapper.dataset.pose).toBe('stand');
      });
    });

    it('画面の大きさ・幅の区切りが変わると、保存した値から家を決め直し、保存はしない', () => {
      localStorage.setItem(HOME_STORAGE_KEY, JSON.stringify({ v: 1, xRate: 0.5, y: 100 }));
      const setItem = vi.spyOn(Storage.prototype, 'setItem');
      const { wrapper } = parts();

      Object.defineProperty(document.documentElement, 'offsetWidth', {
        configurable: true,
        value: 880,
      });
      fireEvent(window, new Event('resize'));
      // 0.5 × (880 − 80)
      expect(envNow().home).toEqual({ x: 400, y: 100 });
      expect(wrapper.style.transform).toBe('translate(400px, -100px)');

      const matchMedia = window.matchMedia as unknown as ReturnType<typeof vi.fn>;
      const wide = matchMedia.mock.results
        .map((r) => r.value as ReturnType<typeof mediaQuery>)
        .find((q) => q.media === '(min-width: 768px)');
      if (!wide) throw new Error('wide query not found');
      wide.matches = false;
      renderer.cssSize.mockReturnValue(60);
      const handleWide = wide.addEventListener.mock.calls[0][1] as () => void;
      act(() => handleWide());
      // 0.5 × (880 − 60)
      expect(envNow().home).toEqual({ x: 410, y: 100 });
      expect(renderer.setSize).toHaveBeenLastCalledWith(60);

      expect(setItem).not.toHaveBeenCalled();
    });
  });

  describe('ヘッダーとの重なり', () => {
    let header: HTMLElement;
    let headerBottom: number;
    let observers: { cb: ResizeObserverCallback; targets: Element[]; disconnect: () => void }[];

    beforeEach(() => {
      headerBottom = 72;
      header = document.createElement('header');
      header.setAttribute('data-global-header', '');
      header.getBoundingClientRect = () => ({ bottom: headerBottom }) as DOMRect;
      document.body.append(header);
      observers = [];
      vi.stubGlobal(
        'ResizeObserver',
        class {
          entry: (typeof observers)[number];
          constructor(cb: ResizeObserverCallback) {
            this.entry = { cb, targets: [], disconnect: vi.fn() };
            observers.push(this.entry);
          }
          observe(target: Element) {
            this.entry.targets.push(target);
          }
          disconnect() {
            this.entry.disconnect();
          }
        }
      );
    });

    afterEach(() => {
      header.remove();
    });

    const headerObserver = () => {
      const found = observers.find((o) => o.targets.includes(header));
      if (!found) throw new Error('header observer not found');
      return found;
    };

    it('保存した家がヘッダーの裏なら、ヘッダーの下端まで下げる', () => {
      // 画面の高さ 800 − ヘッダー 72 − 大きさ 80 = 648 が上限
      localStorage.setItem(HOME_STORAGE_KEY, JSON.stringify({ v: 1, xRate: 0.5, y: 760 }));
      renderMascot();

      expect(envNow().home).toEqual({ x: 600, y: 648 });
    });

    it('出かける流れには、ヘッダーに覆われた分を除いた高さを渡す', () => {
      renderMascot();

      expect(envNow().viewportH).toBe(728);
    });

    it('ヘッダーの高さが変わったら（ResizeObserver）、家を収め直し、アンマウントで見張りをやめる', () => {
      localStorage.setItem(HOME_STORAGE_KEY, JSON.stringify({ v: 1, xRate: 0.5, y: 648 }));
      const { unmount } = renderMascot();
      expect(envNow().home).toEqual({ x: 600, y: 648 });

      headerBottom = 120;
      act(() => headerObserver().cb([], {} as ResizeObserver));

      expect(envNow().home).toEqual({ x: 600, y: 600 });
      expect(envNow().viewportH).toBe(680);
      unmount();
      expect(headerObserver().disconnect).toHaveBeenCalled();
    });

    it('ヘッダーの裏で離すと、ヘッダーの下端に家を置く', () => {
      let now = 1000;
      vi.spyOn(performance, 'now').mockImplementation(() => now);
      vi.stubGlobal('devicePixelRatio', 1);
      vi.stubGlobal('requestAnimationFrame', () => 0);
      vi.stubGlobal('cancelAnimationFrame', vi.fn());
      const { container } = renderMascot();
      const hit = container.querySelector('[data-mascot-hit]') as HTMLElement;

      // 家 (20, 20) から上へ 750px → (20, 770)。ゆっくり置く（離す直前 100ms に動きが無い）
      fireEvent.pointerDown(hit, { button: 0, pointerId: 1, clientX: 50, clientY: 740 });
      fireEvent.pointerMove(hit, { pointerId: 1, buttons: 1, clientX: 50, clientY: -10 });
      now += 200;
      fireEvent.pointerUp(hit, { pointerId: 1, clientX: 50, clientY: -10 });

      expect(envNow().home).toEqual({ x: 20, y: 648 });
    });

    it('画面の大きさが変わったら（resize）、ヘッダーの高さを測り直して家を収め直す', () => {
      localStorage.setItem(HOME_STORAGE_KEY, JSON.stringify({ v: 1, xRate: 0.5, y: 648 }));
      renderMascot();

      // ResizeObserver を呼ばずに resize だけを送る
      headerBottom = 120;
      fireEvent(window, new Event('resize'));

      expect(envNow().home).toEqual({ x: 600, y: 600 });
      expect(envNow().viewportH).toBe(680);
    });

    it('つままれている間にヘッダーの高さが変わっても家を決め直さず、離したときに新しい下端で収める', () => {
      let now = 1000;
      vi.spyOn(performance, 'now').mockImplementation(() => now);
      vi.stubGlobal('devicePixelRatio', 1);
      vi.stubGlobal('requestAnimationFrame', () => 0);
      vi.stubGlobal('cancelAnimationFrame', vi.fn());
      const { container } = renderMascot();
      const hit = container.querySelector('[data-mascot-hit]') as HTMLElement;

      fireEvent.pointerDown(hit, { button: 0, pointerId: 1, clientX: 50, clientY: 740 });
      fireEvent.pointerMove(hit, { pointerId: 1, buttons: 1, clientX: 50, clientY: -10 });
      headerBottom = 120;
      act(() => headerObserver().cb([], {} as ResizeObserver));
      // つままれている間の家は元のまま
      expect(envNow().home).toEqual({ x: 20, y: 20 });

      now += 200;
      fireEvent.pointerUp(hit, { pointerId: 1, clientX: 50, clientY: -10 });

      // 800 − 120 − 80
      expect(envNow().home).toEqual({ x: 20, y: 600 });
    });

    it('WebGL が使えないときは、ヘッダーの見張りをすぐにやめる', () => {
      create.mockReturnValue(null);
      renderMascot();

      expect(headerObserver().disconnect).toHaveBeenCalled();
    });

    it('ヘッダーが無いページでは、画面の上端まで使える', () => {
      header.remove();
      renderMascot();

      expect(envNow().viewportH).toBe(800);
    });
  });

  it('devicePixelRatio が変わると今の大きさで setSize し直し、新しい倍率を見張る', () => {
    renderMascot();
    const matchMedia = window.matchMedia as unknown as ReturnType<typeof vi.fn>;
    const resolutionQueries = () =>
      matchMedia.mock.results
        .map((r) => r.value as ReturnType<typeof mediaQuery>)
        .filter((q) => q.media.startsWith('(resolution:'));
    const [first] = resolutionQueries();
    const handleDpr = first.addEventListener.mock.calls[0][1] as () => void;

    act(() => handleDpr());

    expect(renderer.setSize).toHaveBeenLastCalledWith(80);
    expect(first.removeEventListener).toHaveBeenCalledWith('change', handleDpr);
    const [, second] = resolutionQueries();
    expect(second.addEventListener).toHaveBeenCalledWith('change', handleDpr);
  });

  it('外れるときに dispose する', () => {
    const { unmount } = renderMascot();

    unmount();
    expect(renderer.dispose).toHaveBeenCalled();
  });

  it('外れるときに、出かけている分のずれと data-trip・data-pose を消す', () => {
    const { container, unmount } = renderMascot();
    const wrapper = container.querySelector('[data-mascot]') as HTMLElement;
    wrapper.style.transform = 'translate(100px, -20px)';
    wrapper.dataset.trip = 'walkOut';
    wrapper.dataset.pose = 'walk';

    unmount();

    expect(wrapper.style.transform).toBe('');
    expect(wrapper.dataset.trip).toBeUndefined();
    expect(wrapper.dataset.pose).toBeUndefined();
  });

  describe('チャット', () => {
    /** performance.now() の値。眠る・出かけるまでの時間を進めるために書き換える */
    let now: number;
    /** 出かける流れの環境（家は既定の左下） */
    const tripEnv = {
      viewportW: 1280,
      viewportH: 800,
      size: 80,
      reduced: false,
      home: { x: 20, y: 20 },
    };
    /** 今の出かける流れの状態（本物の TripController を今の時刻で進めて読む） */
    const tripState = () => tripOf().update(now, tripEnv).state;
    const dialog = () => screen.queryByRole('dialog', { name: 'ナビとおしゃべり' });
    const tap = (hit: HTMLElement) => {
      fireEvent.pointerDown(hit, { button: 0, pointerId: 1, clientX: 50, clientY: 740 });
      fireEvent.pointerUp(hit, { pointerId: 1, clientX: 50, clientY: 740 });
    };
    const parts = () => {
      const result = renderMascot();
      return {
        ...result,
        hit: result.container.querySelector('[data-mascot-hit]') as HTMLElement,
        wrapper: result.container.querySelector('[data-mascot]') as HTMLElement,
        talkButton: screen.getByRole('button', { name: 'ナビと話す' }),
      };
    };

    beforeEach(() => {
      now = 1000;
      vi.spyOn(performance, 'now').mockImplementation(() => now);
      vi.stubGlobal('devicePixelRatio', 1);
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({
          ok: true,
          status: 200,
          json: async () => ({ reply: 'こんにちは！' }),
        })
      );
    });

    it('家で体をタップすると、ジャンプしてにっこりし、頭の上にチャット欄を開いて話す姿になる', () => {
      const { hit } = parts();

      act(() => tap(hit));

      expect(renderer.jump).toHaveBeenCalledTimes(1);
      expect(faceNow()).toBe('smile');
      expect(dialog()?.style.bottom).toBe('112px');
      expect(tripState()).toBe('talk');
    });

    it('眠っているときにタップしても（押した操作で寝ぼけてから）開く', () => {
      const { hit } = parts();
      now += SLEEP_MS + 1000;

      act(() => tap(hit));

      expect(dialog()).not.toBeNull();
      expect(tripState()).toBe('talk');
    });

    it('出かけているときのタップでは開かず、今までどおりジャンプしてにっこりする', () => {
      const { hit } = parts();
      now += OUT_MS + 100;
      expect(tripState()).toBe('walkOut');

      act(() => tap(hit));

      expect(dialog()).toBeNull();
      expect(renderer.jump).toHaveBeenCalledTimes(1);
      expect(faceNow()).toBe('smile');
    });

    it('マスコットの飾り（aria-hidden）の外に「ナビと話す」ボタンを置き、押すと開いて入力欄へフォーカスを移す', () => {
      const { talkButton, wrapper } = parts();

      expect(wrapper.contains(talkButton)).toBe(false);
      talkButton.focus();
      act(() => fireEvent.click(talkButton));

      expect(dialog()).not.toBeNull();
      expect(document.activeElement).toBe(
        screen.getByRole('textbox', { name: 'ナビに話しかける' })
      );
      expect(tripState()).toBe('talk');
    });

    it('Escape で閉じると、開く前のボタンへフォーカスを戻し、家で数え直す', () => {
      const { talkButton } = parts();
      talkButton.focus();
      act(() => fireEvent.click(talkButton));

      now += 60_000;
      act(() => {
        fireEvent.keyDown(screen.getByRole('textbox', { name: 'ナビに話しかける' }), {
          key: 'Escape',
        });
      });

      expect(dialog()).toBeNull();
      expect(document.activeElement).toBe(talkButton);
      expect(tripState()).toBe('home');
      // 閉じた時刻から OUT_MS で出かける
      now += OUT_MS - 1;
      expect(tripState()).toBe('home');
      now += 1;
      expect(tripState()).toBe('walkOut');
    });

    it('開いているときにボタンを押すと、閉じずに入力欄へフォーカスを移す', () => {
      const { talkButton } = parts();
      act(() => fireEvent.click(talkButton));
      talkButton.focus();

      act(() => fireEvent.click(talkButton));

      expect(dialog()).not.toBeNull();
      expect(document.activeElement).toBe(
        screen.getByRole('textbox', { name: 'ナビに話しかける' })
      );
    });

    it('開いたまま体をつまむと閉じて、つままれた姿になる', () => {
      const { hit, wrapper } = parts();
      act(() => tap(hit));

      act(() => {
        fireEvent.pointerDown(hit, { button: 0, pointerId: 2, clientX: 50, clientY: 740 });
        fireEvent.pointerMove(hit, { pointerId: 2, buttons: 1, clientX: 70, clientY: 700 });
      });

      expect(dialog()).toBeNull();
      expect(wrapper.dataset.trip).toBe('held');
      expect(tripState()).toBe('held');
    });

    it('つままれているあいだは、ボタンを押しても開かない', () => {
      const { hit, talkButton } = parts();
      act(() => {
        fireEvent.pointerDown(hit, { button: 0, pointerId: 1, clientX: 50, clientY: 740 });
        fireEvent.pointerMove(hit, { pointerId: 1, buttons: 1, clientX: 70, clientY: 700 });
      });

      act(() => fireEvent.click(talkButton));

      expect(dialog()).toBeNull();
      expect(tripState()).toBe('held');
    });

    it('返事を待つあいだは読み込み中の顔、届いたらにっこり', async () => {
      const { hit } = parts();
      act(() => tap(hit));
      now += 5000;

      fireEvent.change(screen.getByRole('textbox', { name: 'ナビに話しかける' }), {
        target: { value: 'こんにちは' },
      });
      fireEvent.keyDown(screen.getByRole('textbox', { name: 'ナビに話しかける' }), {
        key: 'Enter',
      });
      expect(faceNow()).toBe('loading');

      await within(screen.getByRole('list')).findByText('こんにちは！');
      expect(faceNow()).toBe('smile');
    });

    it('返事を待っている途中で閉じると、読み込み中の顔をやめる', () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(() => new Promise(() => {}))
      );
      const { hit } = parts();
      act(() => tap(hit));
      now += 5000;
      const input = screen.getByRole('textbox', { name: 'ナビに話しかける' });
      fireEvent.change(input, { target: { value: 'こんにちは' } });
      fireEvent.keyDown(input, { key: 'Enter' });
      expect(faceNow()).toBe('loading');

      act(() => fireEvent.click(screen.getByRole('button', { name: '閉じる' })));

      expect(dialog()).toBeNull();
      expect(faceNow()).toBe('eyes');
    });

    it('開いているあいだにフッターが見えて持ち上がると、チャット欄も一緒に上がる', () => {
      let footerTop = 2000;
      const footer = document.createElement('footer');
      footer.setAttribute('data-global-footer', '');
      footer.getBoundingClientRect = () => ({ top: footerTop }) as DOMRect;
      document.body.appendChild(footer);
      vi.stubGlobal('requestAnimationFrame', () => 0);
      try {
        const { hit } = parts();
        act(() => tap(hit));
        expect(dialog()?.style.bottom).toBe('112px');

        footerTop = 650;
        act(() => fireEvent.scroll(window));

        // 持ち上げ 150px（家 20 + 持ち上げ 150 + 大きさ 80 + 12）
        expect(dialog()?.style.bottom).toBe('262px');
      } finally {
        footer.remove();
      }
    });

    it('WebGL が使えないときは、ボタンを押しても開かない', () => {
      create.mockReturnValue(null);
      renderMascot();

      act(() => fireEvent.click(screen.getByRole('button', { name: 'ナビと話す' })));

      expect(dialog()).toBeNull();
    });
  });
});
