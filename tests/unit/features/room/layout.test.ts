import { describe, expect, it } from 'vitest';
import { devicePxPerDot } from '@/src/features/mascot/libs/grid';
import {
  CAP_BOTTOM,
  CAP_SIDE,
  CAP_TOP,
  DOG,
  DOOR_BODY_OFFSET,
  layoutRoom,
  MIN_ROOM,
  NAVI_HALF_WIDTH,
  overlaps,
  type RoomLayout,
  WINDOW_MARGIN,
} from '@/src/features/room/libs/layout';
import { furnitureAt } from '@/src/features/room/libs/roomController';
import { roomScale } from '@/src/features/room/libs/roomScale';
import { dogBox } from '@/src/features/room/renderer/dog';
import { animatedParts } from '@/src/features/room/renderer/paint';

/**
 * 画面の幅・高さ（CSS px）を、mountRoom と同じく 1 ドット = devicePxPerDot(dpr) デバイスピクセルの部屋の大きさにする
 * （ヘッダーの 64px を除く）
 */
const room = (cssW: number, cssH: number, dpr = 2): RoomLayout => {
  const dot = devicePxPerDot(dpr) / dpr;
  return layoutRoom(Math.floor(cssW / dot), Math.floor((cssH - 64) / dot));
};

/** 窓を掛けられる大きさ */
const WITH_WINDOW = [
  { name: 'スマホ（390×844）', layout: room(390, 844) },
  { name: 'タブレット（768×1024）', layout: room(768, 1024) },
  { name: 'デスクトップ（1280×800）', layout: room(1280, 800) },
  { name: '横向きのスマホ（844×390）', layout: room(844, 390) },
  { name: '折りたたみスマホ（280×653）', layout: room(280, 653) },
  { name: 'Windows の 125% 表示（1280×720、dpr 1.25）', layout: room(1280, 720, 1.25) },
];

/** 背の低い横向きのスマホ。窓を掛ける高さが無い */
const LOW = [
  { name: '横向きのスマホ（667×330）', layout: room(667, 330) },
  { name: '横向きの小さいスマホ（568×280）', layout: room(568, 280) },
];

const SIZES = [...WITH_WINDOW, ...LOW];

/** 扱う大きさ（MIN_ROOM 以上）を一通り。名前の付いた大きさの間にある境目（狭い部屋への切り替えなど）も確かめる */
const SWEEP: { name: string; layout: RoomLayout }[] = [];
for (let w = MIN_ROOM.width; w <= 700; w += 3) {
  for (let h = MIN_ROOM.height; h <= 460; h += 9) {
    SWEEP.push({ name: `${w}×${h} ドット`, layout: layoutRoom(w, h) });
  }
}

/** 床が空いているときだけ置く家具 */
const OPTIONAL: readonly string[] = ['door', 'record', 'tank', 'plant'];

/** 窓とその周り（カーテン・窓台） */
const windowArea = (win: { x: number; y: number; width: number; height: number }) => ({
  x: win.x - WINDOW_MARGIN.x,
  y: win.y - WINDOW_MARGIN.top,
  width: win.width + WINDOW_MARGIN.x * 2,
  height: win.height + WINDOW_MARGIN.top + WINDOW_MARGIN.bottom,
});

/** 配置の決まりのうち、崩れているもの（無ければ空） */
const issuesOf = (layout: RoomLayout): string[] => {
  const issues: string[] = [];
  const floor = layout.furniture.filter((f) => f.mount === 'floor');
  const ids = floor.map((f) => f.id).filter((id) => !OPTIONAL.includes(id));
  if (ids.join() !== 'desk,shelf,bed') issues.push(`床の家具が ${ids.join()}`);
  for (let i = 1; i < floor.length; i++) {
    if (floor[i].x < floor[i - 1].x + floor[i - 1].width) {
      issues.push(`${floor[i - 1].id} と ${floor[i].id} が重なる`);
    }
  }
  for (const f of floor) {
    if (f.x < layout.wallLeft || f.x + f.width > layout.wallRight) issues.push(`${f.id} が壁の外`);
    if (f.y <= layout.wallTop) issues.push(`${f.id} が天井に食い込む`);
  }
  for (const f of layout.furniture) {
    if (f.spotX < layout.minX || f.spotX > layout.maxX) issues.push(`${f.id} の立つ位置が範囲の外`);
  }
  // 椅子は机の真ん中の手前にあり、座ったナビの体（幅 26 ドット）を背もたれで隠せる
  const desk = floor.find((f) => f.id === 'desk');
  const { seat } = layout;
  if (desk) {
    if (seat.x !== desk.spotX) issues.push('座る位置が机の立つ位置と違う');
    if (Math.abs(seat.x - (desk.x + desk.width / 2)) > 1) issues.push('椅子が机の真ん中に無い');
    if (seat.x - seat.width / 2 < desk.x || seat.x + seat.width / 2 > desk.x + desk.width)
      issues.push('椅子が机からはみ出す');
  }
  if (seat.width < NAVI_HALF_WIDTH * 2) issues.push('背もたれがナビの体より狭い');
  if (!(layout.wallTop < seat.backTop && seat.backTop < seat.y && seat.y < layout.backY))
    issues.push('背もたれ・座面の高さが崩れている');
  const win = layout.furniture.find((f) => f.id === 'window');
  if (win) {
    const area = windowArea(win);
    if (area.y <= layout.wallTop) issues.push('窓が天井に食い込む');
    if (area.x < layout.wallLeft || area.x + area.width > layout.wallRight)
      issues.push('窓が壁の外');
    for (const f of floor) if (overlaps(win, f)) issues.push(`窓が ${f.id} に重なる`);
  }
  // 載せた物は本棚の天板の上に収まり、窓に重ならない
  const record = layout.furniture.find((f) => f.id === 'record');
  const shelf = floor.find((f) => f.id === 'shelf');
  if (record?.mount === 'top' && shelf) {
    if (record.y + record.height !== shelf.y) issues.push('レコードが本棚の上に載っていない');
    if (record.x < shelf.x || record.x + record.width > shelf.x + shelf.width)
      issues.push('レコードが本棚からはみ出す');
    if (win && overlaps(record, windowArea(win))) issues.push('レコードが窓に重なる');
  }
  const door = floor.find((f) => f.id === 'door');
  if (door && win && overlaps(door, windowArea(win))) issues.push('ドアがカーテン・窓台に重なる');
  if (door && shelf && shelf.y <= door.y + DOOR_BODY_OFFSET)
    issues.push('本棚がドア本体より低くない');
  // 床の家具の前に立って ↑ を押すと、その家具を調べる
  for (const f of floor) {
    if (f.action !== null && furnitureAt(layout, f.spotX)?.id !== f.id)
      issues.push(`${f.id} の前でほかの家具を調べる`);
  }
  const { dog } = layout.decor;
  if (dog.minX - DOG.width / 2 < layout.wallLeft || dog.maxX + DOG.width / 2 > layout.wallRight)
    issues.push('犬が壁の外を歩く');
  if (dog.minX >= dog.maxX) issues.push('犬の歩く幅が無い');
  const dogArea = dogBox(dog);
  const sharing = animatedParts(layout, 'day').filter(({ box }) => overlaps(box, dogArea));
  if (sharing.length > 1) issues.push('犬の範囲が、ほかの動く部分に重なる');
  const bed = floor.find((f) => f.id === 'bed');
  if (bed && (layout.pillow.x <= bed.x || layout.pillow.x >= bed.x + bed.width)) {
    issues.push('枕がベッドの外');
  }
  const items = [...layout.decor.posters];
  const { clock } = layout.decor;
  if (clock) items.push({ x: clock.x - 8, y: clock.y - 8, width: 16, height: 16 });
  for (const item of items) {
    if (win && overlaps(item, windowArea(win))) issues.push('飾りが窓に重なる');
    for (const f of layout.furniture)
      if (f.mount !== 'wall' && overlaps(item, f)) issues.push(`飾りが ${f.id} に重なる`);
  }
  return issues;
};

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
  });

  it.each(WITH_WINDOW)('$name: 窓を掛ける（飾りなので調べられない）', ({ layout }) => {
    expect(byId(layout, 'window').action).toBeNull();
  });

  it.each(LOW)('$name: 窓は掛けず、天井に食い込ませない', ({ layout }) => {
    expect(layout.furniture.find((f) => f.id === 'window')).toBeUndefined();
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
    '$name: 床の家具は重ならず、左から机・本棚・（ドア・水槽・植物）・ベッドの順に並ぶ',
    ({ layout }) => {
      const floor = layout.furniture.filter((f) => f.mount === 'floor');
      const ids = floor.map((f) => f.id);
      expect(ids.filter((id) => !OPTIONAL.includes(id))).toEqual(['desk', 'shelf', 'bed']);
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

  it.each(WITH_WINDOW)('$name: 窓は壁の中にあり、床の家具に重ならない', ({ layout }) => {
    const win = byId(layout, 'window');
    expect(win.x - WINDOW_MARGIN.x).toBeGreaterThanOrEqual(layout.wallLeft);
    expect(win.x + win.width + WINDOW_MARGIN.x).toBeLessThanOrEqual(layout.wallRight);
    expect(win.y - WINDOW_MARGIN.top).toBeGreaterThan(layout.wallTop);
    for (const f of layout.furniture.filter((f) => f.mount === 'floor')) {
      expect(overlaps(win, f)).toBe(false);
    }
  });

  it.each(SIZES)('$name: ポスター・時計は窓と床の家具に重ならない', ({ layout }) => {
    expect(issuesOf(layout).filter((issue) => issue.startsWith('飾り'))).toEqual([]);
  });

  // 扱う大きさすべてで、上の決まりが崩れない（名前の付いた大きさだけでは、間の境目を見落とすため）
  it('扱う大きさ（MIN_ROOM 以上）なら、どの大きさでも家具・窓・飾りが重ならず、壁の中に収まる', () => {
    for (const { name, layout } of SWEEP) {
      expect.soft(issuesOf(layout), name).toEqual([]);
    }
  });

  it('幅 360px のスマホから上なら、出口のドアとレコードを置く。水槽は広い部屋だけ', () => {
    for (const layout of [room(360, 740), room(390, 844), room(768, 1024), room(1280, 800)]) {
      expect(byId(layout, 'door').action).toBe('leave');
      expect(byId(layout, 'record').action).toBe('music');
    }
    expect(byId(room(1280, 800), 'tank').action).toBeNull();
    // パソコンの画面では、レコードの前に立って ↑ でかけられる
    for (const [w, h] of [
      [1280, 720],
      [1280, 800],
      [1440, 900],
      [1536, 864],
      [1920, 1080],
      [2560, 1440],
    ])
      expect(byId(room(w, h), 'record').mount, `${w}×${h}`).toBe('floor');
    expect(room(390, 844).furniture.some((f) => f.id === 'tank')).toBe(false);
  });

  it('幅 600px 未満は狭い部屋になり、スタンドを置かない', () => {
    const phone = room(390, 844);
    const desktop = room(1280, 800);
    expect(phone.narrow).toBe(true);
    expect(desktop.narrow).toBe(false);
    expect(room(768, 1024).narrow).toBe(false);
    expect(phone.decor.floorLamp).toBeNull();
    expect(desktop.decor.floorLamp).not.toBeNull();
  });

  it.each([
    [320, 568, 2],
    [360, 740, 3],
    [390, 664, 3],
    [390, 844, 3],
    [430, 932, 3],
    [540, 900, 2],
  ])(
    '縦向きのスマホ（%i×%i）では、窓が縦長になりすぎず、余った高さで本棚とドアを高くし、時計を掛ける',
    (cssW, cssH, dpr) => {
      const { width, height } = roomScale(cssW, cssH - 64, dpr);
      const layout = layoutRoom(width, height);
      const low = layoutRoom(width, 160);
      const win = byId(layout, 'window');
      expect(win.height / win.width).toBeLessThan(1.2);
      expect(byId(layout, 'shelf').height).toBeGreaterThan(byId(low, 'shelf').height);
      const door = layout.furniture.find((f) => f.id === 'door');
      if (door) expect(door.height).toBeGreaterThan(byId(low, 'door').height);
      expect(layout.decor.clock).not.toBeNull();
    }
  );

  it('広い部屋では、壁の高さが余っても窓台・ドア・本棚を高くしない', () => {
    const layout = layoutRoom(480, 270);
    const win = byId(layout, 'window');
    expect(layout.floorY - (win.y + win.height)).toBe(60);
    expect(win.height).toBe(116);
    expect(byId(layout, 'door').height).toBe(71);
    expect(byId(layout, 'shelf').height).toBe(56);
  });

  it('縦に長い部屋では、背の低い部屋より窓を大きくし、壁の上に棚を足す', () => {
    const tall = room(390, 844);
    const short = room(844, 390);
    expect(byId(tall, 'window').height).toBeGreaterThan(byId(short, 'window').height);
    expect(tall.decor.wallShelves.length).toBeGreaterThan(short.decor.wallShelves.length);
  });

  it.each(SIZES)(
    '$name: 椅子は机の真ん中の手前にあり、背もたれは座ったナビの体より広い',
    ({ layout }) => {
      expect(issuesOf(layout).filter((issue) => /椅子|座る|背もたれ/.test(issue))).toEqual([]);
    }
  );

  it('座る位置は机の真ん中の椅子、寝る位置はベッドの上', () => {
    const layout = room(1280, 800);
    const desk = byId(layout, 'desk');
    const bed = byId(layout, 'bed');
    expect(layout.seat.x).toBe(desk.spotX);
    expect(layout.seat.x).toBe(desk.x + desk.width / 2);
    expect(layout.seat.y).toBeLessThan(layout.backY);
    expect(layout.seat.backTop).toBeLessThan(layout.seat.y);
    expect(layout.pillow.x).toBeGreaterThan(bed.x);
    expect(layout.pillow.x).toBeLessThan(bed.x + bed.width);
    expect(layout.pillow.y).toBeLessThan(layout.backY);
  });

  it('同じ大きさなら同じ配置を返す（乱数を使わない）', () => {
    expect(layoutRoom(640, 368)).toEqual(layoutRoom(640, 368));
  });
});
