import { describe, expect, it } from 'vitest';
import { type ChatAnchor, placeChatPanel } from '@/src/features/mascot/libs/chatPlacement';

const desktop = { w: 1280, h: 800 };
const phone = { w: 320, h: 700 };
const anchor = (x: number, y: number, size: number, viewport = desktop): ChatAnchor => ({
  x,
  y,
  size,
  viewport,
});

/** 欄が画面の内側（左右と上下に 12px の余白）に収まっているか */
const expectInside = (a: ChatAnchor) => {
  const p = placeChatPanel(a);
  expect(p.left).toBeGreaterThanOrEqual(12);
  expect(p.left + p.width).toBeLessThanOrEqual(a.viewport.w - 12);
  const bottom = p.edge === 'bottom' ? p.y : p.y - p.maxHeight;
  const top = p.edge === 'bottom' ? p.y + p.maxHeight : p.y;
  expect(bottom).toBeGreaterThanOrEqual(12);
  expect(top).toBeLessThanOrEqual(a.viewport.h - 12);
  return p;
};

describe('placeChatPanel', () => {
  it('既定の家（左下）では、マスコットの頭の上に 320px の吹き出しを置き、しっぽをマスコットの中心に向ける', () => {
    const p = expectInside(anchor(20, 20, 80));

    expect(p).toEqual({
      left: 12,
      width: 320,
      // マスコットの上端（20 + 80）から 12px 上
      edge: 'bottom',
      y: 112,
      maxHeight: 800 - 12 - 112,
      // 欄の左（12）からマスコットの中心（60）まで
      tailX: 48,
    });
  });

  it('狭い画面では、幅を画面から左右 12px を除いた幅にする', () => {
    const p = expectInside(anchor(20, 20, 60, phone));

    expect(p.width).toBe(320 - 24);
    expect(p.edge).toBe('bottom');
  });

  it('マスコットが画面の中ほどにいれば、欄の中心をマスコットの中心にそろえる', () => {
    const p = expectInside(anchor(600, 100, 80));

    expect(p.left + p.width / 2).toBe(640);
    expect(p.tailX).toBe(160);
  });

  it('右の端の家では、欄を画面に収め、しっぽは角丸にかからない範囲でマスコットへ寄せる', () => {
    const p = expectInside(anchor(1180, 20, 80));

    expect(p.left).toBe(1280 - 12 - 320);
    expect(p.tailX).toBe(1220 - p.left);

    // 左の端に寄せた家（x = 0）では、マスコットの中心（30）が欄の角丸の中に入るため、角から 24px の位置で止める
    const corner = expectInside(anchor(0, 20, 60, phone));
    expect(corner.tailX).toBe(24);
  });

  it('上に入らない（家が画面の上のほう）ときは、右横に、上端をマスコットの上端にそろえて下へ伸ばす', () => {
    const p = expectInside(anchor(20, 600, 80));

    expect(p).toMatchObject({ left: 20 + 80 + 12, edge: 'top', y: 680, tailX: null });
    expect(p.maxHeight).toBe(680 - 12);
  });

  it('右横にも入らなければ左横に置く', () => {
    const p = expectInside(anchor(1180, 600, 80));

    expect(p).toMatchObject({ left: 1180 - 12 - 320, edge: 'top', y: 680 });
  });

  it('狭い画面で上にも横にも入らなければ、マスコットの下に置く', () => {
    const p = expectInside(anchor(20, 560, 60, phone));

    expect(p).toMatchObject({ edge: 'top', y: 560 - 12, tailX: null });
    expect(p.maxHeight).toBe(560 - 12 - 12);
  });

  it('どこにも十分な高さが無い（背の低い画面）ときは、いちばん高さのとれる場所にする', () => {
    const short = { w: 844, h: 200 };
    const p = placeChatPanel(anchor(20, 20, 60, short));

    // 上は 200 − 12 − 92 = 96、横は 80 − 12 = 68、下は 0
    expect(p).toMatchObject({ edge: 'bottom', y: 92, maxHeight: 96 });
  });

  it('幅と要る高さを渡せる（要る高さが 0 なら、低い画面でも横や下に回さず頭の上に置く）', () => {
    const low = { w: 1280, h: 200 };
    const p = placeChatPanel(anchor(600, 20, 80, low), { maxWidth: 260, minHeight: 0 });

    expect(p).toMatchObject({ width: 260, edge: 'bottom', y: 112, tailX: 130 });
  });
});
