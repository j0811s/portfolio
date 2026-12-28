import { hexToRgb } from '@/src/features/hero/libs/hexToRgb';
import { Ripples } from '@/src/features/hero/libs/ripples';
import {
  type BoardColors,
  type BoardFrame,
  BoardRenderer,
} from '@/src/features/hero/renderer/BoardRenderer';

const FRAME_MS = 1000 / 30;
const FRAME_JITTER_MS = 4;
const MAX_STEP_S = 0.1;
const POINTER_EASE_PER_S = 9;
const STILL_TIME_S = 20;

type BoardState = 'running' | 'paused' | 'still' | 'unsupported';

export type Board = {
  /** 画面の座標（clientX・clientY）から波を広げる */
  ripple: (clientX: number, clientY: number, strength: number) => void;
  unmount: () => void;
};

function readColors(): BoardColors {
  const style = getComputedStyle(document.documentElement);
  const read = (name: string) => {
    const color = hexToRgb(style.getPropertyValue(name));
    if (!color) throw new Error(`${name} を 16 進の色として読めません`);
    return color;
  };
  return {
    light: read('--neumorphism-light'),
    dark: read('--neumorphism-dark'),
    accent: read('--theme-primary'),
  };
}

/** ヒーローの背景の盤面を動かす。text のまわりは文字が読めるよう平らにする */
export function mountBoard(canvas: HTMLCanvasElement, text: HTMLElement): Board {
  const events = new AbortController();
  const { signal } = events;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const darkScheme = window.matchMedia('(prefers-color-scheme: dark)');
  const ripples = new Ripples();
  const pointer = { x: 0, y: 0, strength: 0 };
  const target = { clientX: 0, clientY: 0, active: false };

  let active: { renderer: BoardRenderer; colors: BoardColors } | null = null;
  let flatArea: BoardFrame['flatArea'] = { left: 0, top: 0, right: 0, bottom: 0 };
  let onScreen = true;
  let raf = 0;
  let lastFrameAt = 0;

  const setState = (state: BoardState) => {
    canvas.dataset.heroBoard = state;
  };

  const draw = (timeS: number) => {
    active?.renderer.draw({
      timeS,
      colors: active.colors,
      pointer,
      ripples: ripples.toUniform(timeS),
      flatArea,
    });
  };

  const followPointer = (stepS: number) => {
    const rect = canvas.getBoundingClientRect();
    const ease = 1 - Math.exp(-stepS * POINTER_EASE_PER_S);
    const x = target.clientX - rect.left;
    const y = target.clientY - rect.top;
    const inside = target.active && x >= 0 && y >= 0 && x <= rect.width && y <= rect.height;
    if (inside) {
      const jump = pointer.strength < 0.01;
      pointer.x = jump ? x : pointer.x + (x - pointer.x) * ease;
      pointer.y = jump ? y : pointer.y + (y - pointer.y) * ease;
    }
    pointer.strength += ((inside ? 1 : 0) - pointer.strength) * ease;
  };

  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    if (now - lastFrameAt < FRAME_MS - FRAME_JITTER_MS) return;
    followPointer(Math.min((now - lastFrameAt) / 1000, MAX_STEP_S));
    lastFrameAt = now;
    draw(now / 1000);
  };

  const refresh = () => {
    cancelAnimationFrame(raf);
    if (!active) {
      setState('unsupported');
    } else if (reducedMotion.matches || active.renderer.software) {
      pointer.strength = 0;
      ripples.clear();
      setState('still');
      draw(STILL_TIME_S);
    } else if (onScreen && !document.hidden) {
      setState('running');
      raf = requestAnimationFrame(loop);
    } else {
      setState('paused');
    }
  };

  const start = () => {
    try {
      const colors = readColors();
      const renderer = BoardRenderer.create(canvas);
      active = renderer && { renderer, colors };
    } catch (error) {
      active = null;
      console.warn('[hero] 背景の盤面を表示できません', error);
    }
    refresh();
  };

  const updateColors = () => {
    if (!active) return;
    active.colors = readColors();
    refresh();
  };

  const measure = () => {
    const base = canvas.getBoundingClientRect();
    const rect = text.getBoundingClientRect();
    flatArea = {
      left: rect.left - base.left,
      top: rect.top - base.top,
      right: rect.right - base.left,
      bottom: rect.bottom - base.top,
    };
    if (canvas.dataset.heroBoard === 'still') refresh();
  };

  const ripple: Board['ripple'] = (clientX, clientY, strength) => {
    if (canvas.dataset.heroBoard !== 'running') return;
    const rect = canvas.getBoundingClientRect();
    ripples.add(clientX - rect.left, clientY - rect.top, strength, performance.now() / 1000);
  };

  const aim = (event: PointerEvent) => {
    target.clientX = event.clientX;
    target.clientY = event.clientY;
    target.active = true;
  };
  const release = () => {
    target.active = false;
  };

  window.addEventListener('pointermove', aim, { signal, passive: true });
  window.addEventListener(
    'pointerdown',
    (event) => {
      aim(event);
      if (event.clientY <= canvas.getBoundingClientRect().bottom) {
        ripple(event.clientX, event.clientY, 1);
      }
    },
    { signal, passive: true }
  );
  window.addEventListener(
    'pointerup',
    (event) => {
      if (event.pointerType !== 'mouse') release();
    },
    { signal }
  );
  window.addEventListener('pointercancel', release, { signal });
  document.documentElement.addEventListener('pointerleave', release, { signal });
  document.addEventListener('visibilitychange', refresh, { signal });
  reducedMotion.addEventListener('change', refresh, { signal });
  darkScheme.addEventListener('change', updateColors, { signal });
  canvas.addEventListener(
    'webglcontextlost',
    (event) => {
      event.preventDefault();
      active = null;
      refresh();
    },
    { signal }
  );
  canvas.addEventListener('webglcontextrestored', start, { signal });

  start();

  const themeObserver = new MutationObserver(updateColors);
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });
  const resizeObserver = new ResizeObserver(measure);
  resizeObserver.observe(canvas);
  resizeObserver.observe(text);
  const screenObserver = new IntersectionObserver((entries) => {
    onScreen = entries.at(-1)?.isIntersecting ?? onScreen;
    refresh();
  });
  screenObserver.observe(canvas);

  return {
    ripple,
    unmount: () => {
      events.abort();
      themeObserver.disconnect();
      resizeObserver.disconnect();
      screenObserver.disconnect();
      cancelAnimationFrame(raf);
      active?.renderer.dispose();
      active = null;
    },
  };
}
