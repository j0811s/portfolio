import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HOME,
  HOME_STORAGE_KEY,
  headerInset,
  homeFromStored,
  parseStoredHome,
  resolveHome,
  serializeHome,
} from '@/src/features/mascot/libs/placement';

const PC = { w: 1280, h: 800 };
const SP = { w: 375, h: 700 };

describe('headerInset', () => {
  it('ヘッダーの下端を、覆われている高さにする（小数は切り上げ）', () => {
    expect(headerInset(72, 800)).toBe(72);
    expect(headerInset(72.4, 800)).toBe(73);
  });

  it('ヘッダーが無い・値が数でないときは 0', () => {
    expect(headerInset(null, 800)).toBe(0);
    expect(headerInset(Number.NaN, 800)).toBe(0);
  });

  it('0〜画面の高さに収める', () => {
    expect(headerInset(-10, 800)).toBe(0);
    expect(headerInset(900, 800)).toBe(800);
  });
});

describe('resolveHome', () => {
  it('画面の内側ならそのまま返す', () => {
    expect(resolveHome({ x: 300, y: 200 }, PC, 80)).toEqual({ x: 300, y: 200 });
  });

  it('画面の外の家を内側に収める', () => {
    expect(resolveHome({ x: -50, y: 900 }, PC, 80)).toEqual({ x: 0, y: 720 });
    expect(resolveHome({ x: 5000, y: -10 }, PC, 80)).toEqual({ x: 1124, y: 0 });
  });

  it('PageTop に重なると、左へ出すのと上へ出すのとで近いほうへ出る', () => {
    expect(resolveHome({ x: 1200, y: 60 }, PC, 80)).toEqual({ x: 1200, y: 76 });
    expect(resolveHome({ x: 1150, y: 14 }, PC, 80)).toEqual({ x: 1124, y: 14 });
  });

  it('左へも上へも同じ距離なら左へ出る', () => {
    expect(resolveHome({ x: 1180, y: 20 }, PC, 80)).toEqual({ x: 1124, y: 20 });
  });

  it('左へ出すと x が負になるときは上へ出る', () => {
    const r = resolveHome({ x: 0, y: 20 }, { w: 100, h: 800 }, 80);
    expect(r).toEqual({ x: 0, y: 76 });
  });

  it('背の低い画面では上へ出せないので左へ出る', () => {
    expect(resolveHome({ x: 1200, y: 20 }, { w: 1280, h: 140 }, 80)).toEqual({ x: 1124, y: 20 });
  });

  it('左にも上にも出せない小さい画面では画面の内側にとどまる', () => {
    const r = resolveHome({ x: 40, y: 20 }, { w: 100, h: 100 }, 80);
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.x).toBeLessThanOrEqual(20);
    expect(r.y).toBeGreaterThanOrEqual(0);
    expect(r.y).toBeLessThanOrEqual(20);
  });

  it('PageTop と接するだけなら動かさない', () => {
    expect(resolveHome({ x: 1124, y: 20 }, PC, 80)).toEqual({ x: 1124, y: 20 });
    expect(resolveHome({ x: 1200, y: 76 }, PC, 80)).toEqual({ x: 1200, y: 76 });
  });

  it('既定の家は PageTop を避けている', () => {
    expect(resolveHome(DEFAULT_HOME, PC, 80)).toEqual(DEFAULT_HOME);
  });
});

describe('parseStoredHome', () => {
  it('正しい値を読む', () => {
    expect(parseStoredHome(JSON.stringify({ v: 1, xRate: 0.5, y: 30 }))).toEqual({
      xRate: 0.5,
      y: 30,
    });
  });

  it.each([
    null,
    '',
    '{broken',
    JSON.stringify({ v: 2, xRate: 0.5, y: 30 }),
    JSON.stringify({ v: 1, xRate: 1.5, y: 30 }),
    JSON.stringify({ v: 1, xRate: -0.1, y: 30 }),
    JSON.stringify({ v: 1, xRate: 0.5, y: -1 }),
    JSON.stringify({ v: 1, xRate: 'a', y: 30 }),
    '{"v":1,"xRate":null,"y":30}',
    'null',
    '1',
  ])('壊れた値 %s は null', (raw) => {
    expect(parseStoredHome(raw)).toBeNull();
  });
});

describe('homeFromStored / serializeHome', () => {
  it('null なら既定の家', () => {
    expect(homeFromStored(null, PC, 80)).toEqual(DEFAULT_HOME);
  });

  it('保存の往復で同じ位置に戻る', () => {
    const home = { x: 400, y: 150 };
    const raw = serializeHome(home, PC, 80);
    expect(homeFromStored(parseStoredHome(raw), PC, 80)).toEqual(home);
  });

  it('1280 幅で右端に保存した家を 375 幅・60px で読むと右端（PageTop を避けた位置）', () => {
    const raw = serializeHome({ x: 1200, y: 300 }, PC, 80);
    expect(homeFromStored(parseStoredHome(raw), SP, 60)).toEqual({ x: 315, y: 300 });
    const low = serializeHome({ x: 1200, y: 20 }, PC, 80);
    expect(homeFromStored(parseStoredHome(low), SP, 60)).toEqual({ x: 315, y: 76 });
  });

  it('幅が size 以下なら xRate は 0', () => {
    expect(JSON.parse(serializeHome({ x: 0, y: 5 }, { w: 80, h: 500 }, 80))).toEqual({
      v: 1,
      xRate: 0,
      y: 5,
    });
  });

  it('負の y は 0 にして保存し、読み戻せる', () => {
    expect(parseStoredHome(serializeHome({ x: 10, y: -5 }, PC, 80))).toEqual({
      xRate: 10 / 1200,
      y: 0,
    });
  });

  it('保存キーは mascot-home', () => {
    expect(HOME_STORAGE_KEY).toBe('mascot-home');
  });
});
