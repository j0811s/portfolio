import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Board, mountBoard } from '@/src/features/hero/components/mountBoard';
import { type BoardFrame, BoardRenderer } from '@/src/features/hero/renderer/BoardRenderer';

const RECT = { left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600 } as DOMRect;

class FakeObserver {
  observe() {}
  disconnect() {}
}

function fakeMedia() {
  const media = Object.assign(new EventTarget(), { matches: false });
  return {
    media,
    set(matches: boolean) {
      media.matches = matches;
      media.dispatchEvent(new Event('change'));
    },
  };
}

describe('mountBoard', () => {
  let canvas: HTMLCanvasElement;
  let board: Board;
  let frames: BoardFrame[];
  let reduced: ReturnType<typeof fakeMedia>;
  let pending: Map<number, FrameRequestCallback>;
  let now: number;
  let software: boolean;
  const dispose = vi.fn();

  const step = () => {
    now += 50;
    const callbacks = [...pending.values()];
    pending.clear();
    for (const callback of callbacks) callback(now);
  };
  const setColors = (light: string) => {
    const { style } = document.documentElement;
    style.setProperty('--neumorphism-light', light);
    style.setProperty('--neumorphism-dark', '#000000');
    style.setProperty('--theme-primary', '#ff0000');
  };
  const strengths = () => {
    const ripples = frames.at(-1)?.ripples ?? new Float32Array();
    return [...ripples].filter((_, i) => i % 4 === 3 && ripples[i] > 0);
  };

  beforeEach(() => {
    frames = [];
    pending = new Map();
    now = 60_000;
    software = false;
    reduced = fakeMedia();
    const other = fakeMedia();
    let id = 0;
    vi.stubGlobal('ResizeObserver', FakeObserver);
    vi.stubGlobal('IntersectionObserver', FakeObserver);
    vi.stubGlobal('matchMedia', (query: string) =>
      query.includes('reduced-motion') ? reduced.media : other.media
    );
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      id += 1;
      pending.set(id, callback);
      return id;
    });
    vi.stubGlobal('cancelAnimationFrame', (handle: number) => pending.delete(handle));
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.spyOn(BoardRenderer, 'create').mockImplementation(
      () =>
        ({
          software,
          draw: (frame: BoardFrame) => frames.push(frame),
          dispose,
        }) as unknown as BoardRenderer
    );
    setColors('#ffffff');
    canvas = document.createElement('canvas');
    canvas.getBoundingClientRect = () => RECT;
    board = mountBoard(canvas, document.createElement('div'));
  });

  afterEach(() => {
    board.unmount();
    document.documentElement.removeAttribute('style');
    document.documentElement.removeAttribute('data-theme');
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    dispose.mockClear();
  });

  it('押した所から波を広げ、盤面より下を押したときは広げない', () => {
    window.dispatchEvent(new MouseEvent('pointerdown', { clientX: 100, clientY: 700 }));
    step();
    expect(strengths()).toEqual([]);

    window.dispatchEvent(new MouseEvent('pointerdown', { clientX: 100, clientY: 200 }));
    step();
    expect([...(frames.at(-1)?.ripples.slice(0, 2) ?? [])]).toEqual([100, 200]);
    expect(strengths()).toEqual([1]);
  });

  it('ポインターの下を浮かせる', () => {
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 300, clientY: 200 }));
    step();
    expect(frames.at(-1)?.pointer).toMatchObject({ x: 300, y: 200 });
    expect(frames.at(-1)?.pointer.strength).toBeGreaterThan(0);
  });

  it('動いている途中で動きを減らす設定になると、波を残さずに静止する', () => {
    board.ripple(100, 100, 1);
    step();
    expect(strengths()).toEqual([1]);

    reduced.set(true);
    expect(canvas.dataset.heroBoard).toBe('still');
    expect(strengths()).toEqual([]);
    expect(pending.size).toBe(0);
  });

  it('GPU が無く CPU で描く環境では、1 枚だけ描いて静止する', () => {
    board.unmount();
    frames = [];
    software = true;
    board = mountBoard(canvas, document.createElement('div'));
    expect(canvas.dataset.heroBoard).toBe('still');
    expect(frames).toHaveLength(1);
    expect(pending.size).toBe(0);

    board.ripple(100, 100, 1);
    step();
    expect(frames).toHaveLength(1);
  });

  it('テーマが変わると、色を読み直す', async () => {
    step();
    expect(frames.at(-1)?.colors.light).toEqual([1, 1, 1]);

    setColors('#000000');
    document.documentElement.dataset.theme = 'dark';
    await vi.waitFor(() => {
      step();
      expect(frames.at(-1)?.colors.light).toEqual([0, 0, 0]);
    });
  });

  it('WebGL のコンテキストを失うと止まり、戻ると描き直す', () => {
    canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    expect(canvas.dataset.heroBoard).toBe('unsupported');
    expect(pending.size).toBe(0);

    canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(canvas.dataset.heroBoard).toBe('running');
    const drawn = frames.length;
    step();
    expect(frames.length).toBe(drawn + 1);
  });

  it('外したあとは描かず、操作にも反応しない', () => {
    board.unmount();
    expect(dispose).toHaveBeenCalledOnce();
    expect(pending.size).toBe(0);

    reduced.set(true);
    window.dispatchEvent(new MouseEvent('pointerdown', { clientX: 100, clientY: 100 }));
    expect(frames).toEqual([]);
  });
});
