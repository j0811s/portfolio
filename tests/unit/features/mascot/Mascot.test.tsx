import { act, fireEvent, render } from '@testing-library/react';
import { createStore, Provider } from 'jotai';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import { Mascot } from '@/src/features/mascot/components/Mascot';
import { FaceController } from '@/src/features/mascot/libs/faceController';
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

const eventsRequested = (spy: MockInstance<FaceController['request']>) =>
  spy.mock.calls.map((call) => call[0]);

describe('Mascot', () => {
  let renderer: ReturnType<typeof fakeRenderer>;
  let request: MockInstance<FaceController['request']>;

  beforeEach(() => {
    renderer = fakeRenderer();
    create.mockReset();
    create.mockReturnValue(renderer);
    nav.pathname = '/';
    vi.stubGlobal('matchMedia', vi.fn(mediaQuery));
    request = vi.spyOn(FaceController.prototype, 'request');
  });

  afterEach(() => {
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
    document.documentElement.dataset.theme = 'dark';
    const { store } = renderMascot('light');

    act(() => store.set(themeAtom, 'dark'));
    expect(eventsRequested(request)).not.toContain('theme');
    expect(renderer.setTheme).toHaveBeenLastCalledWith('dark');

    act(() => store.set(themeAtom, 'light'));
    expect(eventsRequested(request)).toContain('theme');
    expect(renderer.setTheme).toHaveBeenLastCalledWith('light');
  });

  it('data-theme が dark で atom がまだ light のままマウントしても、light の色にせず、びっくりしない（StrictMode でも）', () => {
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

    expect(eventsRequested(request)).not.toContain('theme');
    expect(renderer.setTheme).not.toHaveBeenCalledWith('light');
  });

  it('サイト内のリンクで navStart を 1 回だけ、パスが変わると navEnd', () => {
    const { container, rerenderMascot } = renderMascot();
    const link = document.createElement('a');
    link.href = '/resume/';
    // jsdom は遷移できないため、リンク自身で止める（document の capture より後に呼ばれる）
    link.addEventListener('click', (event) => event.preventDefault());
    container.append(link);

    fireEvent.click(link, { button: 0 });
    expect(eventsRequested(request).filter((e) => e === 'navStart')).toHaveLength(1);
    expect(eventsRequested(request)).not.toContain('navEnd');

    nav.pathname = '/resume/';
    rerenderMascot();
    expect(eventsRequested(request)).toContain('navEnd');
  });

  it('onFaceChange で data-face が変わる', () => {
    const { container } = renderMascot();
    const options = create.mock.calls[0][1] as RobotRendererOptions;

    expect(container.querySelector('[data-mascot]')?.getAttribute('data-face')).toBe('eyes');
    act(() => options.onFaceChange('surprise'));
    expect(container.querySelector('[data-mascot]')?.getAttribute('data-face')).toBe('surprise');
  });

  it('体の範囲（キャンバスではない要素）の主ボタンの pointerdown でジャンプとにっこり', () => {
    const { container } = renderMascot();
    const canvas = container.querySelector('canvas') as HTMLCanvasElement;
    const hit = container.querySelector('[data-mascot-hit]') as HTMLElement;

    // キャンバスは透明な部分のクリックを下へ通すので、キャンバス自体では反応しない
    fireEvent.pointerDown(canvas, { button: 0 });
    expect(renderer.jump).not.toHaveBeenCalled();

    fireEvent.pointerDown(hit, { button: 2 });
    expect(renderer.jump).not.toHaveBeenCalled();

    fireEvent.pointerDown(hit, { button: 0 });
    expect(renderer.jump).toHaveBeenCalledTimes(1);
    expect(eventsRequested(request)).toContain('click');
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

    it('フッターが見えていないときは動かさない', () => {
      const { container } = renderMascot();
      const wrapper = container.querySelector('[data-mascot]') as HTMLElement;
      expect(wrapper.style.transform).toBe('');
    });

    it('スクロールでフッターが見えたら、見えている高さだけ持ち上げて位置を測り直す', () => {
      const { container } = renderMascot();
      const wrapper = container.querySelector('[data-mascot]') as HTMLElement;

      footerTop = 650;
      scrollAndFlush();
      expect(wrapper.style.transform).toBe('translateY(-150px)');
      expect(renderer.remeasure).toHaveBeenCalled();

      footerTop = 900;
      scrollAndFlush();
      expect(wrapper.style.transform).toBe('');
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
      expect(wrapper.style.transform).toBe('translateY(-40px)');

      unmount();
      expect(disconnect).toHaveBeenCalled();
    });

    it('画面の大きさが変わったときも計算し直す', () => {
      const { container } = renderMascot();
      const wrapper = container.querySelector('[data-mascot]') as HTMLElement;

      footerTop = 700;
      fireEvent(window, new Event('resize'));
      expect(wrapper.style.transform).toBe('translateY(-100px)');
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
});
