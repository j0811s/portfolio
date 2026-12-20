import { describe, expect, it } from 'vitest';
import {
  CAP_BOTTOM,
  CAP_SIDE,
  CAP_TOP,
  layoutRoom,
  NAVI_HALF_WIDTH,
  overlaps,
  type RoomLayout,
  WINDOW_MARGIN,
} from '@/src/features/room/libs/layout';

/** 画面の幅・高さ（CSS px）を、1 ドット 2px の部屋の大きさにする（ヘッダーの 64px を除く） */
const room = (cssW: number, cssH: number): RoomLayout =>
  layoutRoom(Math.ceil(cssW / 2), Math.ceil((cssH - 64) / 2));

const SIZES = [
  { name: 'スマホ（390×844）', layout: room(390, 844) },
  { name: 'タブレット（768×1024）', layout: room(768, 1024) },
  { name: 'デスクトップ（1280×800）', layout: room(1280, 800) },
  { name: '横向きのスマホ（844×390）', layout: room(844, 390) },
];

const byId = (layout: RoomLayout, id: string) => {
  const found = layout.furniture.find((f) => f.id === id);
  if (!found) throw new Error(`${id} が無い`);
  return found;
};

describe('layoutRoom', () => {
  it.each(SIZES)('$name: 床と壁の線が切り口の内側に並ぶ', ({ layout }) => {
    expect(layout.wallTop).toBe(CAP_TOP);
    expect(layout.wallLeft).toBe(CAP_SIDE);
    expect(layout.wallRight).toBe(layout.width - CAP_SIDE);
    expect(layout.floorY).toBeGreaterThan(layout.wallTop);
    expect(layout.backY).toBeGreaterThan(layout.floorY);
    expect(layout.walkY).toBeGreaterThan(layout.backY);
    expect(layout.walkY).toBeLessThan(layout.height - CAP_BOTTOM);
  });

  it.each(SIZES)('$name: 机・本棚・ベッドがあり、それぞれ調べられる', ({ layout }) => {
    expect(byId(layout, 'desk').action).toBe('pc');
    expect(byId(layout, 'shelf').action).toBe('skills');
    expect(byId(layout, 'bed').action).toBe('sleep');
    expect(byId(layout, 'window').action).toBeNull();
  });

  it.each(SIZES)(
    '$name: 家具の立つ位置は、ナビが歩ける範囲（体が壁に入らない）に入る',
    ({ layout }) => {
      expect(layout.minX - NAVI_HALF_WIDTH).toBeGreaterThan(layout.wallLeft);
      expect(layout.maxX + NAVI_HALF_WIDTH).toBeLessThan(layout.wallRight);
      for (const f of layout.furniture) {
        expect(f.spotX).toBeGreaterThanOrEqual(layout.minX);
        expect(f.spotX).toBeLessThanOrEqual(layout.maxX);
      }
    }
  );

  it.each(SIZES)(
    '$name: 床の家具は重ならず、左から机・本棚・（植物）・ベッドの順に並ぶ',
    ({ layout }) => {
      const floor = layout.furniture.filter((f) => f.id !== 'window');
      const ids = floor.map((f) => f.id);
      expect(ids.filter((id) => id !== 'plant')).toEqual(['desk', 'shelf', 'bed']);
      for (let i = 1; i < floor.length; i++) {
        expect(floor[i].x).toBeGreaterThanOrEqual(floor[i - 1].x + floor[i - 1].width);
      }
      for (const f of floor) {
        expect(f.x).toBeGreaterThanOrEqual(layout.wallLeft);
        expect(f.x + f.width).toBeLessThanOrEqual(layout.wallRight);
        // 家具は床の奥の線に立つ
        expect(f.y + f.height).toBe(layout.backY);
        expect(f.y).toBeGreaterThan(layout.wallTop);
      }
    }
  );

  it.each(SIZES)('$name: 窓は壁の中にあり、床の家具に重ならない', ({ layout }) => {
    const win = byId(layout, 'window');
    expect(win.x - WINDOW_MARGIN.x).toBeGreaterThanOrEqual(layout.wallLeft);
    expect(win.x + win.width + WINDOW_MARGIN.x).toBeLessThanOrEqual(layout.wallRight);
    expect(win.y - WINDOW_MARGIN.top).toBeGreaterThan(layout.wallTop);
    for (const f of layout.furniture.filter((f) => f.id !== 'window')) {
      expect(overlaps(win, f)).toBe(false);
    }
  });

  it.each(SIZES)('$name: ポスター・時計は窓と床の家具に重ならない', ({ layout }) => {
    const win = byId(layout, 'window');
    const windowArea = {
      x: win.x - WINDOW_MARGIN.x,
      y: win.y - WINDOW_MARGIN.top,
      width: win.width + WINDOW_MARGIN.x * 2,
      height: win.height + WINDOW_MARGIN.top + WINDOW_MARGIN.bottom,
    };
    const floor = layout.furniture.filter((f) => f.id !== 'window');
    const items = [...layout.decor.posters];
    const { clock } = layout.decor;
    if (clock) items.push({ x: clock.x - 8, y: clock.y - 8, width: 16, height: 16 });
    for (const item of items) {
      expect(overlaps(item, windowArea)).toBe(false);
      for (const f of floor) expect(overlaps(item, f)).toBe(false);
    }
  });

  it('幅 600px 未満は狭い部屋になり、椅子とスタンドが小さく・無くなる', () => {
    const phone = room(390, 844);
    const desktop = room(1280, 800);
    expect(phone.narrow).toBe(true);
    expect(desktop.narrow).toBe(false);
    expect(room(768, 1024).narrow).toBe(false);
    expect(phone.decor.chair.width).toBeLessThan(desktop.decor.chair.width);
    expect(phone.decor.floorLamp).toBeNull();
    expect(desktop.decor.floorLamp).not.toBeNull();
  });

  it('縦に長い部屋では、窓を大きくし、壁の上に棚を足す', () => {
    const tall = room(390, 844);
    const short = room(844, 390);
    expect(byId(tall, 'window').height).toBeGreaterThan(byId(short, 'window').height);
    expect(tall.decor.wallShelves.length).toBeGreaterThan(short.decor.wallShelves.length);
  });

  it('座る位置は机の右の椅子、寝る位置はベッドの上', () => {
    const layout = room(1280, 800);
    const desk = byId(layout, 'desk');
    const bed = byId(layout, 'bed');
    expect(layout.seat.x).toBe(desk.spotX);
    expect(layout.seat.x).toBeGreaterThan(desk.x + layout.decor.deskWidth);
    expect(layout.seat.y).toBeLessThan(layout.backY);
    expect(layout.pillow.x).toBeGreaterThan(bed.x);
    expect(layout.pillow.x).toBeLessThan(bed.x + bed.width);
    expect(layout.pillow.y).toBeLessThan(layout.backY);
  });

  it('同じ大きさなら同じ配置を返す（乱数を使わない）', () => {
    expect(layoutRoom(640, 368)).toEqual(layoutRoom(640, 368));
  });
});
