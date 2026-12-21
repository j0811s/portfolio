import { describe, expect, it } from 'vitest';
import { devicePxPerDot } from '@/src/features/mascot/libs/grid';
import { MIN_ROOM } from '@/src/features/room/libs/layout';
import {
  MAX_ROOM,
  MIN_SCALED_WIDTH,
  type RoomScale,
  roomScale,
} from '@/src/features/room/libs/roomScale';

/** ヘッダーの高さ（CSS px）。部屋はその下の高さいっぱい */
const HEADER = 64;

const VIEWPORTS = [
  { name: 'デスクトップ 1280×800', w: 1280, h: 800 },
  { name: 'フル HD 1920×1080', w: 1920, h: 1080 },
  { name: 'WQHD 2560×1440', w: 2560, h: 1440 },
  { name: 'スマホ 390×844', w: 390, h: 844 },
  { name: 'タブレット 768×1024', w: 768, h: 1024 },
  { name: '横向きのスマホ 844×390', w: 844, h: 390 },
  { name: '折りたたみスマホ 280×653', w: 280, h: 653 },
];
const DPRS = [1, 1.25, 2, 3];

const CASES = VIEWPORTS.flatMap((v) =>
  DPRS.map((dpr) => ({
    name: `${v.name}・dpr ${dpr}`,
    areaW: v.w,
    areaH: v.h - HEADER,
    dpr,
    scale: roomScale(v.w, v.h - HEADER, dpr),
  }))
);

/** 部屋のまわり（左・右・上・下）の余り（CSS px） */
const gaps = (s: RoomScale, areaW: number, areaH: number) => ({
  left: s.originX * s.dotCss,
  right: areaW - (s.originX + s.width) * s.dotCss,
  top: s.originY * s.dotCss,
  bottom: areaH - (s.originY + s.height) * s.dotCss,
});

describe('roomScale', () => {
  it.each(CASES)(
    '$name: 部屋は MAX_ROOM 以下で、描く範囲の中に収まる',
    ({ scale, areaW, areaH, dpr }) => {
      expect(scale.width).toBeLessThanOrEqual(MAX_ROOM.width);
      expect(scale.height).toBeLessThanOrEqual(MAX_ROOM.height);
      // 拡大で MIN_ROOM より小さくはしない（拡大しなくても MIN_ROOM に届かない画面は、もともと扱わない大きさ）
      const base = devicePxPerDot(dpr);
      if (Math.floor((areaW * dpr) / base) >= MIN_ROOM.width) {
        expect(scale.width).toBeGreaterThanOrEqual(MIN_ROOM.width);
      }
      if (Math.floor((areaH * dpr) / base) >= MIN_ROOM.height) {
        expect(scale.height).toBeGreaterThanOrEqual(MIN_ROOM.height);
      }
      const g = gaps(scale, areaW, areaH);
      expect(Math.min(g.left, g.right, g.top, g.bottom)).toBeGreaterThanOrEqual(0);
    }
  );

  it.each(CASES)(
    '$name: 1 ドットは整数のデバイスピクセルで、マスコットのドットより小さくしない',
    ({ scale, dpr }) => {
      expect(Number.isInteger(scale.pxPerDot)).toBe(true);
      expect(scale.pxPerDot).toBeGreaterThanOrEqual(devicePxPerDot(dpr));
      expect(scale.dotCss).toBeCloseTo(scale.pxPerDot / dpr, 10);
    }
  );

  it.each(CASES)(
    '$name: 部屋は真ん中に置く（左右・上下の余りの差は 1 ドット以内）',
    ({ scale, areaW, areaH }) => {
      const g = gaps(scale, areaW, areaH);
      expect(Math.abs(g.left - g.right)).toBeLessThanOrEqual(scale.dotCss + 1e-9);
      expect(Math.abs(g.top - g.bottom)).toBeLessThanOrEqual(scale.dotCss + 1e-9);
      // キャンバスは描く範囲全体を覆う
      expect(scale.fullWidth * scale.dotCss).toBeGreaterThanOrEqual(areaW - 1e-9);
      expect(scale.fullHeight * scale.dotCss).toBeGreaterThanOrEqual(areaH - 1e-9);
    }
  );

  it.each(CASES)('$name: 必要より大きく拡大しない', ({ scale, areaW, areaH, dpr }) => {
    if (scale.pxPerDot === devicePxPerDot(dpr)) return;
    // 1 デバイスピクセル小さいドットでは、部屋が MAX_ROOM を超える
    const smaller = scale.pxPerDot - 1;
    const w = Math.floor((areaW * dpr) / smaller);
    const h = Math.floor((areaH * dpr) / smaller);
    expect(w > MAX_ROOM.width || h > MAX_ROOM.height).toBe(true);
  });

  it('広いデスクトップでは、画面の大きさや dpr によらず同じくらいのドット数の部屋を拡大して見せる', () => {
    for (const { name, w, h } of VIEWPORTS.slice(0, 3)) {
      for (const dpr of [1, 2]) {
        const s = roomScale(w, h - HEADER, dpr);
        expect.soft(s.width, `${name}・dpr ${dpr}`).toBeGreaterThanOrEqual(400);
        expect.soft(s.dotCss, `${name}・dpr ${dpr}`).toBeGreaterThan(2);
      }
    }
    // 2560×1440 は 1280×800 よりドットが大きい
    expect(roomScale(2560, 1440 - HEADER, 1).dotCss).toBeGreaterThan(
      roomScale(1280, 800 - HEADER, 1).dotCss
    );
  });

  it('縦に長いスマホでは拡大せず（部屋の幅は今までどおり）、上下の余りを断面で埋める', () => {
    const s = roomScale(390, 844 - HEADER, 3);
    expect(s.pxPerDot).toBe(devicePxPerDot(3));
    expect(s.width).toBe(Math.floor((390 * 3) / devicePxPerDot(3)));
    expect(s.height).toBe(MAX_ROOM.height);
    expect(s.originY).toBeGreaterThan(0);
    expect(s.fullHeight).toBeGreaterThan(s.height);
  });

  it('縦向きのタブレットでは、高さに合わせて拡大しても、狭い部屋（スマホの配置）の幅にはしない', () => {
    for (const dpr of DPRS) {
      const s = roomScale(768, 1024 - HEADER, dpr);
      expect.soft(s.width, `dpr ${dpr}`).toBeGreaterThanOrEqual(MIN_SCALED_WIDTH);
      expect.soft(s.height, `dpr ${dpr}`).toBe(MAX_ROOM.height);
      expect.soft(s.originY, `dpr ${dpr}`).toBeGreaterThan(0);
    }
  });

  it('上限より小さい範囲では、今までどおりのドット（devicePxPerDot）で、範囲いっぱいの部屋', () => {
    const s = roomScale(844, 390 - HEADER, 2);
    expect(s).toMatchObject({ pxPerDot: 4, dotCss: 2, width: 422, height: 163 });
    expect(s).toMatchObject({ originX: 0, originY: 0, fullWidth: 422, fullHeight: 163 });
  });
});
