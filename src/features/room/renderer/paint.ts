import type { Furniture, FurnitureId, RoomLayout } from '@/src/features/room/libs/layout';
import { DOOR_BODY_OFFSET, RECORD, WINDOW_MARGIN } from '@/src/features/room/libs/layout';
import type { TimeOfDay } from '@/src/features/room/libs/timeOfDay';
import type { Light } from './lighting';
import { type Box, type Color, Raster, seeded } from './raster';

/** 部屋の色（光の計算の前の色。ダークのテーマでは lighting.ts が暗くする） */
const C = {
  wall: 0xe8eaf0,
  wall2: 0xdfe2e9,
  wallLine: 0xcdd0d8,
  trim: 0xf8f9fb,
  trimShade: 0xd2d5dd,
  cap: 0xb9bdc7,
  capD: 0x9fa3ae,
  capL: 0xd0d3db,
  ceilD: 0xc9ccd4,
  floor: 0xdcc5a3,
  floor2: 0xd3bb97,
  floorLine: 0xbb9e79,
  wood: 0xc08f60,
  woodL: 0xd6a878,
  woodD: 0x9a6c43,
  woodDD: 0x6f4b2c,
  ink: 0x3d3f47,
  ink2: 0x5a5d66,
  metal: 0xa9aeb7,
  metalD: 0x82878f,
  orange: 0xff7e0f,
  orangeD: 0xd4620a,
  orangeL: 0xffab5e,
  curtainLine: 0xf39a4c,
  blue: 0x7fb2dd,
  blueD: 0x5d8fc0,
  blueL: 0xa9cdea,
  white: 0xfbfbfd,
  paper: 0xf1eee6,
  shade: 0xe2e3e8,
  green: 0x78b06a,
  greenD: 0x4f8a4a,
  greenL: 0xa3d48c,
  pot: 0xd0805a,
  potD: 0xa85e3e,
  potL: 0xe09a74,
  rug: 0xe9ad78,
  rug2: 0xf6d3a6,
  rugD: 0xc9844f,
  screen: 0x1d2533,
  screenBlink: 0x3a4a66,
  bulb: 0xfff1c2,
  doorWood: 0x8a5a3a,
  doorD: 0x6b4229,
  doorL: 0xa97850,
  knob: 0xffc24b,
  outside: 0xfff1c4,
  outsideD: 0xffd87a,
  exit: 0x2f8f63,
  water: 0x4aa3cf,
  waterL: 0x7cc6e6,
  waterD: 0x2f7fae,
  sand: 0xe3cf9f,
  weed: 0x3f9a5f,
  disc: 0x24262d,
  discL: 0x4a4e59,
  dog: 0xffffff,
  dogD: 0xb9bdca,
  dogEar: 0xc9a880,
  tongue: 0xf0a0a0,
  bookShade: 0x000000,
} as const;

const BOOKS: readonly Color[] = [
  0xe07a5f, 0x81b29a, 0xf2cc8f, 0x5f7fbf, 0x9b7fbf, 0xff7e0f, 0x7fb2dd,
];
const CODE: readonly Color[] = [0x7fd1b9, 0xffb36b, 0x9ab8ff, 0xe6e6e6];
const GARLAND: readonly Color[] = [0xffd36b, 0xff9a5a, 0x9fe0ff, 0xc8f59a];

/** 窓の外の色（空は上から下への帯） */
const SKY: Record<TimeOfDay, { bands: readonly Color[]; hill: Color; hill2: Color; far: Color }> = {
  day: {
    bands: [0x78bfea, 0x8ecbef, 0xa6d7f3, 0xc0e3f6],
    hill: 0xa7cfa0,
    hill2: 0x8fbf8a,
    far: 0xc7d8e6,
  },
  evening: {
    bands: [0x4a4785, 0x7d5795, 0xc96f78, 0xf29a62, 0xffcf7a],
    hill: 0x6a4f74,
    hill2: 0x523d5e,
    far: 0x8d6a86,
  },
  night: {
    bands: [0x0c1129, 0x111a38, 0x172247, 0x1e2c57],
    hill: 0x0b0f22,
    hill2: 0x080b19,
    far: 0x141b38,
  },
};

/** 日本時間の時刻（時計の針） */
export type ClockTime = { hour: number; minute: number };

/** 時計の針と、ナビの使い方で変わる家具の様子 */
export type RoomLive = ClockTime & {
  /** レコードがかかっている */
  playing?: boolean;
  /** 出口のドアが開いている */
  doorOpen?: boolean;
};

/** 毎フレーム描き直す部分。box の外には描かない */
export type AnimatedPart = {
  box: Box;
  /** t は秒。null なら止まった絵（動きを減らす設定） */
  paint: (r: Raster, t: number | null, live: RoomLive) => void;
};

const find = (layout: RoomLayout, id: Furniture['id']): Furniture | undefined =>
  layout.furniture.find((f) => f.id === id);

/** モニターの大きさ（狭い部屋では小さい） */
const monitorOf = (layout: RoomLayout) => {
  const desk = find(layout, 'desk');
  const dx = desk?.x ?? 0;
  const top = layout.backY - 30;
  const sw = layout.narrow ? 20 : 30;
  const sh = layout.narrow ? 15 : 19;
  return { x: dx + (layout.narrow ? 14 : 16), y: top - (sh + 9), sw, sh };
};

export const monitorScreenOf = (layout: RoomLayout): Box => {
  const m = monitorOf(layout);
  return { x: Math.round(m.x + 2), y: Math.round(m.y + 2), width: m.sw, height: m.sh };
};

/** 植物の大きさと、描き直す範囲 */
const plantBox = (cx: number, by: number, big: number): Box => {
  const half = Math.ceil(13 * big) + 3;
  const up = Math.ceil(33 * big) + 4;
  return { x: Math.round(cx) - half, y: Math.round(by) - up, width: half * 2 + 1, height: up };
};

const floorPlantOf = (layout: RoomLayout) => {
  const plant = find(layout, 'plant');
  if (!plant) return null;
  return { cx: plant.x + plant.width / 2, by: layout.backY, big: layout.narrow ? 0.8 : 1.1 };
};

const shelfPlantsOf = (layout: RoomLayout) =>
  layout.decor.wallShelves
    .filter((s) => s.plant)
    .map((s) => ({ cx: s.x + s.width * 0.8, by: s.y, big: 0.55 }));

// ---------- 家具・飾り ----------

function drawSky(
  r: Raster,
  x: number,
  y: number,
  w: number,
  h: number,
  t: number | null,
  time: TimeOfDay
): void {
  const sky = SKY[time];
  const n = sky.bands.length;
  for (let i = 0; i < n; i++) {
    const by = y + Math.floor((h * i) / n);
    const bh = Math.floor((h * (i + 1)) / n) - Math.floor((h * i) / n);
    r.rect(x, by, w, bh, sky.bands[i], true);
    if (i > 0) for (let xx = x; xx < x + w; xx += 2) r.rect(xx, by, 1, 1, sky.bands[i - 1], true);
  }
  const rand = seeded(7);
  const time0 = t ?? 0;
  if (time === 'day') {
    for (let c = 0; c < 3; c++) {
      const span = w + 40;
      const cx = x - 20 + ((rand() * span + time0 * (1.5 + c)) % span);
      const cy = y + 6 + c * h * 0.14;
      r.rect(cx, cy, 14, 3, C.white, true);
      r.rect(cx + 3, cy - 2, 7, 2, C.white, true);
      r.rect(cx - 2, cy + 1, 4, 2, C.white, true);
    }
  } else if (time === 'evening') {
    r.ellipse(x + w * 0.68, y + h * 0.8, 7, 7, 0xffe08a, true);
    for (let c = 0; c < 2; c++) {
      const cx = x + w * (0.15 + 0.45 * c) + ((time0 * 0.8) % 8);
      r.rect(cx, y + h * (0.3 + 0.15 * c), 16, 2, 0xf7a27a, true);
    }
  } else {
    for (let s = 0; s < w * h * 0.012; s++) {
      const sx = x + rand() * w;
      const sy = y + rand() * h * 0.7;
      const phase = rand() * 6;
      const bright = rand() > 0.8;
      if (t === null || Math.sin(t * 1.5 + phase) > -0.4)
        r.rect(sx, sy, 1, 1, bright ? 0xfff6c8 : 0xcdd6ff, true);
    }
    const mx = x + w * 0.75;
    const my = y + h * 0.22;
    r.ellipse(mx, my, 5, 5, 0xf4f0cf, true);
    r.ellipse(mx + 2.5, my - 1.5, 4.5, 4.5, sky.bands[0], true);
  }
  // 遠くの街と丘
  const randB = seeded(11);
  let bx = x;
  while (bx < x + w) {
    const bw = 5 + Math.floor(randB() * 7);
    const bh = 6 + Math.floor(randB() * h * 0.25);
    r.rect(bx, y + h - bh - 4, bw, bh + 4, sky.far, true);
    if (time === 'night') {
      for (let wy = y + h - bh - 2; wy < y + h - 5; wy += 3) {
        for (let wx = bx + 1; wx < bx + bw - 1; wx += 2)
          if (randB() > 0.65) r.rect(wx, wy, 1, 1, 0xffd36b, true);
      }
    }
    bx += bw + 1;
  }
  for (let xx = x; xx < x + w; xx++) {
    const hy = 4 + 2.5 * Math.sin(xx * 0.09) + 1.5 * Math.sin(xx * 0.23 + 1);
    r.rect(xx, y + h - hy, 1, hy, sky.hill, true);
    r.rect(xx, y + h - Math.max(1, hy - 3), 1, Math.max(1, hy - 3), sky.hill2, true);
  }
}

function drawWindow(r: Raster, win: Box, t: number | null, time: TimeOfDay): void {
  const { x, y, width: w, height: h } = win;
  r.rect(x - 3, y - 3, w + 6, h + 6, C.trim);
  r.rect(x - 3, y + h + 1, w + 6, 2, C.trimShade);
  r.setClip(win);
  drawSky(r, x, y, w, h, t, time);
  r.setClip(windowArea(win));
  r.rect(x + Math.floor(w / 2) - 1, y, 2, h, C.trim);
  r.rect(x, y + Math.floor(h / 2) - 1, w, 2, C.trim);
  r.rect(x - 6, y + h + 3, w + 12, 3, C.trim);
  r.rect(x - 6, y + h + 6, w + 12, 1, C.trimShade);
  // カーテンレールとカーテン（裾がゆれる）
  r.rect(x - 12, y - 8, w + 24, 2, C.woodD);
  r.rect(x - 14, y - 9, 3, 4, C.woodDD);
  r.rect(x + w + 11, y - 9, 3, 4, C.woodDD);
  const length = h + 14;
  for (const side of [0, 1]) {
    const cx0 = side ? x + w - 4 : x - 10;
    for (let i = 0; i < length; i++) {
      const sway = t === null ? 0 : Math.round(Math.sin(t * 1.3 + i * 0.12) * (i / length) * 1.5);
      const cw = 14 + Math.round((i / length) * 2);
      const sx = cx0 + (side ? 0 : -Math.round((i / length) * 2)) + sway;
      r.rect(sx, y - 6 + i, cw, 1, C.orangeL);
      r.rect(sx + 4, y - 6 + i, 1, 1, C.curtainLine);
      r.rect(sx + 9, y - 6 + i, 1, 1, C.curtainLine);
    }
    r.rect(cx0 + (side ? 0 : -2), y + h * 0.55, 16, 2, C.orangeD);
  }
}

const windowArea = (win: Box): Box => ({
  x: win.x - WINDOW_MARGIN.x,
  y: win.y - WINDOW_MARGIN.top,
  width: win.width + WINDOW_MARGIN.x * 2,
  height: win.height + WINDOW_MARGIN.top + WINDOW_MARGIN.bottom,
});

function drawMonitorFrame(r: Raster, layout: RoomLayout): Light {
  const m = monitorOf(layout);
  r.roundRect(m.x, m.y, m.sw + 4, m.sh + 4, C.ink);
  r.rect(m.x + 2, m.y + 2, m.sw, m.sh, C.screen, true);
  r.rect(m.x + m.sw / 2, m.y + m.sh + 4, 4, 3, C.metalD);
  r.rect(m.x + m.sw / 2 - 5, m.y + m.sh + 7, 14, 2, C.metal);
  return { kind: 'mon', x: m.x + m.sw / 2 + 2, y: m.y + m.sh / 2 + 2, r: 70 };
}

function drawMonitorScreen(r: Raster, layout: RoomLayout, t: number | null): void {
  const m = monitorOf(layout);
  r.rect(m.x + 2, m.y + 2, m.sw, m.sh, C.screen, true);
  const scroll = t === null ? 0 : Math.floor(t * 3);
  for (let l = 0; l < Math.floor((m.sh - 2) / 2); l++) {
    const rand = seeded(l + scroll * 13);
    const indent = Math.floor(rand() * 3) * 2;
    const len = 4 + Math.floor(rand() * (m.sw - 10));
    r.rect(
      m.x + 4 + indent,
      m.y + 3 + l * 2,
      Math.min(len, m.sw - 4 - indent),
      1,
      CODE[Math.floor(rand() * 4)],
      true
    );
  }
  if (t !== null && Math.sin(t * 7) > 0.95) r.rect(m.x + 2, m.y + 2, m.sw, 1, C.screenBlink, true);
}

function drawDeskLamp(r: Raster, x: number, by: number): Light {
  r.rect(x - 5, by - 2, 10, 2, C.ink2);
  r.line(x, by - 2, x + 4, by - 14, C.ink2);
  r.line(x + 4, by - 14, x + 10, by - 18, C.ink2);
  r.poly(
    [
      [x + 6, by - 22],
      [x + 14, by - 19],
      [x + 15, by - 14],
      [x + 5, by - 17],
    ],
    C.orange
  );
  r.rect(x + 9, by - 16, 3, 2, C.bulb, true);
  return { kind: 'lamp', x: x + 11, y: by - 13, r: 110 };
}

function drawPlant(r: Raster, x: number, by: number, t: number | null, big: number): void {
  const pw = 12 * big;
  const ph = 11 * big;
  const sway = t === null ? 0 : Math.round(Math.sin(t * 1.1));
  const leaves = [
    [-6, -22],
    [5, -24],
    [-2, -30],
    [8, -16],
    [-9, -14],
    [1, -19],
  ] as const;
  for (const [lx, ly] of leaves) {
    const lxx = x + lx * big + (ly < -20 ? sway : 0);
    const lyy = by - ph + ly * big + 10 * big;
    r.line(x, by - ph, lxx, lyy, C.greenD);
    r.ellipse(lxx, lyy, 4 * big, 2.2 * big, C.green);
    r.rect(lxx - big, lyy - 1, 2 * big, 1, C.greenL);
  }
  r.poly(
    [
      [x - pw / 2, by - ph],
      [x + pw / 2, by - ph],
      [x + pw / 2 - 2 * big, by],
      [x - pw / 2 + 2 * big, by],
    ],
    C.pot
  );
  r.rect(x - pw / 2 - 1, by - ph, pw + 2, 3 * big, C.potD);
  r.rect(x - pw / 2 + 2, by - ph + 4 * big, 2, ph - 6 * big, C.potL);
}

function drawShelfBooks(r: Raster, x: number, y: number, w: number, seed: number): void {
  const rand = seeded(seed);
  let bx = x + 2;
  while (bx < x + w - 4) {
    const bw = 2 + Math.floor(rand() * 3);
    const bh = 7 + Math.floor(rand() * 5);
    if (rand() > 0.85) {
      bx += 3;
      continue;
    }
    const color = BOOKS[Math.floor(rand() * BOOKS.length)];
    r.rect(bx, y - bh, bw, bh, color);
    r.rect(bx, y - bh + 2, bw, 1, darken(color));
    bx += bw;
  }
}

/** 本の背の帯の色（元の色を少し暗くする） */
const darken = (color: Color): Color => {
  const f = 0.87;
  return (
    (Math.round(((color >> 16) & 0xff) * f) << 16) |
    (Math.round(((color >> 8) & 0xff) * f) << 8) |
    Math.round((color & 0xff) * f)
  );
};

function drawBookcase(r: Raster, shelf: Furniture, by: number): void {
  const { x, width: w, height: h } = shelf;
  r.rect(x, by - h, w, h, C.woodD);
  r.rect(x + 2, by - h + 2, w - 4, h - 4, C.woodDD);
  const rows = Math.max(2, Math.floor((h - 6) / 15));
  for (let i = 0; i < rows; i++) {
    const sy = by - h + 2 + Math.round(((h - 4) * (i + 1)) / rows);
    r.rect(x + 2, sy - 2, w - 4, 2, C.wood);
    drawShelfBooks(r, x + 2, sy - 2, w - 4, 21 + i);
  }
  r.rect(x, by - h, w, 2, C.woodL);
}

function drawClock(r: Raster, cx: number, cy: number, clock: ClockTime): void {
  r.ellipse(cx, cy, 7, 7, C.ink);
  r.ellipse(cx, cy, 5.5, 5.5, C.white);
  const hours = (clock.hour % 12) + clock.minute / 60;
  const ha = (hours / 12) * Math.PI * 2;
  const ma = (clock.minute / 60) * Math.PI * 2;
  r.line(cx, cy, cx + Math.sin(ha) * 3, cy - Math.cos(ha) * 3, C.ink);
  r.line(cx, cy, cx + Math.sin(ma) * 4.5, cy - Math.cos(ma) * 4.5, C.orangeD);
}

function drawPoster(r: Raster, p: Box): void {
  r.rect(p.x, p.y, p.width, p.height, C.woodD);
  r.rect(p.x + 2, p.y + 2, p.width - 4, p.height - 4, C.paper);
  r.ellipse(p.x + p.width * 0.62, p.y + p.height * 0.38, p.width * 0.18, p.width * 0.18, C.orange);
  const stripes = [C.blue, C.blueD, C.blueL];
  for (let i = 0; i < 3; i++)
    r.rect(p.x + 4, p.y + p.height - 9 + i * 2, p.width - 8, 1, stripes[i]);
}

function drawHangLamp(r: Raster, cx: number, top: number, len: number): void {
  r.rect(cx, top, 1, len, C.ink2);
  r.poly(
    [
      [cx - 3, top + len],
      [cx + 4, top + len],
      [cx + 8, top + len + 7],
      [cx - 7, top + len + 7],
    ],
    C.white
  );
  r.rect(cx - 7, top + len + 6, 15, 1, C.shade);
  r.rect(cx - 2, top + len + 7, 5, 2, C.bulb, true);
}

/** ガーランドの電球の位置（ひもの区切りごとに、たるませて 12 ドットおき） */
function garlandBulbs(
  layout: RoomLayout
): { x: number; y: number; color: Color; light: boolean }[] {
  const { x0, x1, y } = layout.decor.garland;
  const span = x1 - x0;
  const seg = Math.max(1, Math.round(span / 160));
  const sl = span / seg;
  const bulbs: { x: number; y: number; color: Color; light: boolean }[] = [];
  for (let s = 0; s < seg; s++) {
    for (let i = 0; i <= sl; i++) {
      if (i % 12 !== 6) continue;
      const x = Math.round(x0 + s * sl + i);
      const f = i / sl;
      const yy = y + 10 * 4 * f * (1 - f);
      const n = Math.floor(x / 12);
      bulbs.push({ x, y: yy, color: GARLAND[n % 4], light: n % 6 === 0 });
    }
  }
  return bulbs;
}

function drawGarland(r: Raster, layout: RoomLayout, t: number | null): void {
  const { x0, x1, y } = layout.decor.garland;
  const span = x1 - x0;
  const seg = Math.max(1, Math.round(span / 160));
  const sl = span / seg;
  for (let s = 0; s < seg; s++) {
    for (let i = 0; i <= sl; i++) {
      const f = i / sl;
      r.rect(x0 + s * sl + i, y + 10 * 4 * f * (1 - f), 1, 1, C.ink2);
    }
  }
  for (const b of garlandBulbs(layout)) {
    const on = t === null || Math.sin(t * 2 + b.x) > -0.6;
    r.rect(b.x - 1, b.y + 1, 3, 3, on ? b.color : C.metal, on);
  }
}

function drawDesk(r: Raster, layout: RoomLayout, desk: Furniture): Light[] {
  const back = layout.backY;
  const dx = desk.x;
  const dw = desk.width;
  const top = back - 30;
  r.rect(dx + 2, top + 4, 3, back - top - 4, C.woodD);
  r.rect(dx + dw - 22, top + 4, 20, back - top - 4, C.wood);
  r.rect(dx + dw - 22, top + 4, 1, back - top - 4, C.woodD);
  for (let i = 0; i < 2; i++) {
    r.rect(dx + dw - 20, top + 6 + i * 12, 16, 10, C.woodL);
    r.rect(dx + dw - 13, top + 10 + i * 12, 3, 1, C.woodDD);
  }
  r.rect(dx, top, dw, 4, C.wood);
  r.rect(dx, top, dw, 1, C.woodL);
  r.rect(dx, top + 3, dw, 1, C.woodD);
  const lights = [drawMonitorFrame(r, layout)];
  const m = monitorOf(layout);
  r.rect(m.x + 4, top - 2, m.sw - 12, 2, C.ink2);
  lights.push(drawDeskLamp(r, dx + 6, top));
  // マグカップは、モニターの台の右に置ける幅の机だけ（削って狭くした机では台に重なるので置かない）
  const mug = dx + dw - (layout.narrow ? 8 : 12);
  if (mug >= m.x + m.sw / 2 + 9) {
    r.rect(mug, top - 6, 6, 6, C.orange);
    r.rect(mug + 6, top - 5, 2, 3, C.orangeD);
  }
  return lights;
}

/**
 * 机の真ん中の手前の椅子を、後ろから見て描く（背もたれ・座面の縁・支柱・脚）。
 * 座ったナビの背もたれより下は mountRoom が切り取るので、背もたれが体の手前に見える
 */
function drawChair(r: Raster, layout: RoomLayout): void {
  const back = layout.backY;
  const { x: cx, y: seatY, width: w, backTop } = layout.seat;
  const x = cx - Math.round(w / 2);
  // 背もたれ（縁取り・面・上のつや・下のふくらみ）
  r.roundRect(x, backTop, w, seatY - backTop, C.blueD, false, 2);
  r.roundRect(x + 1, backTop + 1, w - 2, seatY - backTop - 2, C.blue, false, 2);
  r.rect(x + 3, backTop + 2, w - 6, 1, C.blueL);
  r.rect(x + 3, seatY - 5, w - 6, 1, C.blueD);
  // 座面の縁（背もたれより少し広い）
  r.rect(x - 1, seatY, w + 2, 2, C.blueD);
  // 支柱と脚
  r.rect(cx - 3, seatY + 2, 6, 2, C.ink2);
  r.rect(cx - 1, seatY + 4, 2, back - 3 - (seatY + 4), C.metalD);
  r.rect(cx - 9, back - 3, 18, 2, C.metal);
  r.rect(cx - 10, back - 1, 3, 1, C.ink2);
  r.rect(cx + 7, back - 1, 3, 1, C.ink2);
  r.rect(cx - 1, back - 1, 2, 1, C.ink2);
}

/** 出口の看板の文字（3×5 ドット） */
const EXIT_GLYPHS = ['111100111100111', '101101010101101', '111010010010111', '111010010010010'];

/** 出口のドア。開いているときは、奥の外の光を見せる */
function drawDoor(r: Raster, door: Box, open: boolean): void {
  const { x, y, width: w, height: h } = door;
  const cx = x + Math.floor(w / 2);
  // 看板
  r.rect(cx - 10, y, 20, 7, C.exit, true);
  EXIT_GLYPHS.forEach((glyph, index) => {
    [...glyph].forEach((dot, i) => {
      if (dot === '1')
        r.rect(
          cx - 8 + index * 4 + (i % 3) + (index > 1 ? 1 : 0),
          y + 1 + Math.floor(i / 3),
          1,
          1,
          C.white,
          true
        );
    });
  });
  const top = y + DOOR_BODY_OFFSET;
  const height = h - DOOR_BODY_OFFSET;
  r.rect(x, top, w, height, C.doorD);
  r.rect(x, top, w, 1, C.doorL);
  const inner = { x: x + 3, y: top + 3, width: w - 6, height: height - 3 };
  if (open) {
    r.rect(inner.x, inner.y, inner.width, inner.height, C.outside, true);
    r.rect(inner.x, inner.y + inner.height - 8, inner.width, 8, C.outsideD, true);
    r.rect(inner.x, inner.y, 3, inner.height, C.doorWood);
    return;
  }
  r.rect(inner.x, inner.y, inner.width, inner.height, C.doorWood);
  r.rect(inner.x, inner.y, inner.width, 1, C.doorL);
  const pane = { x: inner.x + 4, y: inner.y + 4, width: inner.width - 8, height: 12 };
  r.rect(pane.x - 1, pane.y - 1, pane.width + 2, pane.height + 2, C.doorD);
  r.rect(pane.x, pane.y, pane.width, pane.height, C.outsideD, true);
  r.rect(pane.x + 1, pane.y + 1, Math.floor(pane.width / 2) - 2, 4, C.outside, true);
  r.rect(pane.x + Math.floor(pane.width / 2), pane.y, 1, pane.height, C.doorD);
  r.rect(pane.x, pane.y + 6, pane.width, 1, C.doorD);
  r.rect(inner.x + 4, inner.y + 21, inner.width - 8, inner.height - 26, C.doorD);
  r.rect(inner.x + 4, inner.y + inner.height - 6, inner.width - 8, 1, C.doorL);
  r.rect(inner.x + inner.width - 3, inner.y + Math.floor(inner.height / 2), 2, 3, C.knob);
}

/** レコードプレーヤー（床に置くときは台つき）。かけているあいだは、盤のつやが回り、針が盤に載る */
function drawRecord(r: Raster, item: Box, t: number | null, playing: boolean): void {
  const { x, y, width: w } = item;
  const h = RECORD.height;
  const bottom = y + h;
  const standHeight = item.height - h;
  if (standHeight > 0) {
    // 立てて並べたレコードの見える台
    r.rect(x, bottom, w, standHeight, C.wood);
    r.rect(x + 2, bottom + 2, w - 4, standHeight - 5, C.woodDD);
    const sleeves = [C.orange, C.waterD, C.bulb, C.exit, C.tongue, C.waterL];
    for (let i = 0; i * 2 < w - 7; i++) {
      const color = sleeves[(i * 5 + (i >> 1)) % sleeves.length];
      r.rect(
        x + 3 + i * 2,
        bottom + 4 + (i % 3 === 1 ? 1 : 0),
        1,
        standHeight - 7 - (i % 3 === 1 ? 1 : 0),
        color
      );
    }
    r.rect(x, bottom + standHeight - 1, w, 1, C.woodD);
  }
  r.rect(x, bottom - 5, w, 5, C.woodD);
  r.rect(x, bottom - 5, w, 1, C.woodL);
  r.rect(x + w - 4, bottom - 3, 2, 1, playing ? C.knob : C.woodDD, playing);
  const cx = x + Math.floor(w * 0.42);
  const rx = Math.min(8, Math.floor(w * 0.4));
  const cy = bottom - 7;
  r.ellipse(cx, cy, rx, 3, C.disc);
  const spin = playing && t !== null ? Math.floor(t * 6) % 4 : 0;
  const shine = [
    [-rx + 2, 0],
    [-1, -2],
    [rx - 4, 0],
    [-1, 1],
  ][spin];
  r.rect(cx + shine[0], cy + shine[1], 2, 1, C.discL);
  r.rect(cx - 1, cy - 1, 3, 2, C.orange);
  // アーム
  const pivot = x + w - 3;
  r.rect(pivot - 1, bottom - 8, 2, 3, C.metal);
  if (playing) r.line(pivot, bottom - 9, cx + rx - 3, cy, C.metal);
  else r.rect(pivot, y + 1, 1, h - 7, C.metal);
}

/** 水槽の台とふた（動かない部分） */
function drawTankStand(r: Raster, tank: Box): Light {
  const { x, y, width: w, height: h } = tank;
  const bottom = y + h;
  r.rect(x, bottom - 14, w, 14, C.wood);
  r.rect(x, bottom - 14, w, 1, C.woodL);
  r.rect(x + Math.floor(w / 2), bottom - 12, 1, 10, C.woodD);
  r.rect(x + Math.floor(w / 2) - 4, bottom - 8, 2, 2, C.woodDD);
  r.rect(x + Math.floor(w / 2) + 3, bottom - 8, 2, 2, C.woodDD);
  r.rect(x, bottom - 1, w, 1, C.woodD);
  r.rect(x + 1, y, w - 2, 3, C.ink2);
  r.rect(x + 1, y + 3, w - 2, h - 17, C.metal);
  return { kind: 'mon', x: x + w / 2, y: y + 14, r: 44 };
}

const tankWater = (tank: Box): Box => ({
  x: tank.x + 2,
  y: tank.y + 3,
  width: tank.width - 4,
  height: tank.height - 18,
});

const FISH = [
  { color: C.orange, tail: C.orangeD, y: 0.25, speed: 5, phase: 0 },
  { color: C.bulb, tail: C.knob, y: 0.45, speed: 3.5, phase: 17 },
  { color: C.tongue, tail: C.curtainLine, y: 0.65, speed: 4.2, phase: 33 },
] as const;

/** 水槽の水・水草・泡・魚。魚は端で折り返して泳ぐ */
function drawTankWater(r: Raster, tank: Box, t: number | null): void {
  const { x, y, width: w, height: h } = tankWater(tank);
  const time = t ?? 0;
  r.rect(x, y, w, h, C.water, true);
  r.rect(x, y, w, 1, C.waterL, true);
  r.rect(x, y + Math.floor(h * 0.6), w, Math.ceil(h * 0.4), C.waterD, true);
  r.rect(x, y + h - 3, w, 3, C.sand, true);
  for (const [at, height] of [
    [4, 10],
    [7, 7],
    [w - 7, 12],
  ]) {
    for (let i = 0; i < height; i++) {
      const sway = t === null ? 0 : Math.round(Math.sin(t * 1.2 + i * 0.5 + at) * (i / height));
      r.rect(x + at + sway, y + h - 4 - i, i % 3 ? 1 : 2, 1, C.weed, true);
    }
  }
  for (let i = 0; i < 3; i++) {
    const rise = (time * 4 + i * 6) % (h - 4);
    r.rect(x + w - 12 + (i % 2), y + h - 4 - rise, 1, 1, C.white, true);
  }
  const span = w - 8;
  for (const fish of FISH) {
    const travel = (time * fish.speed + fish.phase) % (span * 2);
    const right = travel < span;
    const fx = x + 1 + (right ? travel : span * 2 - travel);
    const fy = y + 1 + Math.round((h - 8) * fish.y);
    r.rect(fx + (right ? 2 : 0), fy, 4, 3, fish.color, true);
    r.rect(fx + (right ? 0 : 4), fy, 2, 1, fish.tail, true);
    r.rect(fx + (right ? 0 : 4), fy + 2, 2, 1, fish.tail, true);
    r.rect(fx + (right ? 1 : 4), fy + 1, 1, 1, fish.tail, true);
    r.rect(fx + (right ? 5 : 0), fy + 1, 1, 1, C.ink, true);
  }
}

const dogBox = ({ x, y }: { x: number; y: number }): Box => ({
  x: x - 11,
  y: y - 9,
  width: 22,
  height: 9,
});

/** 白い犬。昼は起きてしっぽを振り、ときどきまばたきする。夜は伏せて眠る */
function drawDog(
  r: Raster,
  dog: { x: number; y: number },
  t: number | null,
  time: TimeOfDay
): void {
  const { x, y } = dog;
  const asleep = time === 'night';
  const breath = t !== null && Math.sin(t * (asleep ? 1.2 : 3)) > 0 ? 1 : 0;
  // しっぽ
  if (asleep) r.rect(x - 11, y - 2, 4, 2, C.dog);
  else {
    const wag = t !== null && Math.sin(t * 9) > 0 ? 1 : 0;
    r.rect(x - 10, y - 5, 3, 3, C.dog);
    r.rect(x - 11 + wag, y - 7, 2, 2, C.dog);
    r.rect(x - 9, y - 3, 1, 1, C.dogD);
  }
  // 体と足
  r.roundRect(x - 8, y - 5 - breath, 13, 5 + breath, C.dog, false, 2);
  r.rect(x - 5, y - 3, 1, 2, C.dogD);
  r.rect(x - 8, y - 1, 13, 1, C.dogD);
  r.rect(x + 4, y - 2, 6, 2, C.dog);
  r.rect(x + 4, y - 1, 6, 1, C.dogD);
  // 頭・垂れ耳・鼻
  const hy = asleep ? y - 7 : y - 9;
  r.roundRect(x + 1, hy, 8, 6, C.dog);
  r.rect(x + 8, hy + 3, 3, 3, C.dog);
  r.rect(x + 8, hy + 5, 3, 1, C.dogD);
  r.rect(x + 1, hy + 1, 2, 4, C.dogEar);
  r.rect(x + 10, hy + 3, 1, 1, C.ink);
  if (!asleep) r.rect(x + 1, hy + 6, 6, 1, C.orange);
  if (!asleep && breath) r.rect(x + 9, hy + 6, 1, 1, C.tongue);
  const blink = t !== null && (t + 1) % 4.5 < 0.2;
  if (asleep || blink) r.rect(x + 5, hy + 3, 2, 1, C.dogEar);
  else r.rect(x + 6, hy + 2, 1, 2, C.ink);
}

function drawBed(r: Raster, layout: RoomLayout, bed: Furniture): void {
  const back = layout.backY;
  const { x: bx, width: bw } = bed;
  r.rect(bx, back - 40, 7, 40, C.woodD);
  r.roundRect(bx, back - 42, 7, 4, C.wood);
  r.rect(bx + bw - 6, back - 26, 6, 26, C.woodD);
  r.rect(bx + 3, back - 4, 3, 4, C.woodDD);
  r.rect(bx + bw - 8, back - 4, 3, 4, C.woodDD);
  r.rect(bx + 6, back - 14, bw - 12, 10, C.wood);
  r.rect(bx + 6, back - 14, bw - 12, 1, C.woodL);
  r.rect(bx + 6, back - 5, bw - 12, 1, C.woodD);
  r.rect(bx + 7, back - 21, bw - 13, 7, C.white);
  r.rect(bx + 7, back - 15, bw - 13, 1, C.shade);
  r.roundRect(bx + 8, back - 27, 18, 7, C.white);
  r.rect(bx + 9, back - 22, 16, 1, C.shade);
  r.rect(bx + 28, back - 24, bw - 34, 12, C.blue);
  r.rect(bx + 28, back - 24, bw - 34, 2, C.blueL);
  r.rect(bx + 28, back - 12, bw - 34, 1, C.blueD);
  for (let x = bx + 32; x < bx + bw - 8; x += 8) r.rect(x, back - 19, 2, 2, C.blueL);
}

function drawFloorLamp(r: Raster, x: number, back: number): Light {
  r.rect(x, back - 2, 10, 2, C.ink2);
  r.rect(x + 4, back - 46, 2, 44, C.ink2);
  r.poly(
    [
      [x, back - 58],
      [x + 10, back - 58],
      [x + 12, back - 46],
      [x - 2, back - 46],
    ],
    C.paper
  );
  r.rect(x + 3, back - 46, 4, 1, C.bulb, true);
  return { kind: 'lamp', x: x + 5, y: back - 44, r: 80 };
}

function drawWallShelf(
  r: Raster,
  shelf: RoomLayout['decor']['wallShelves'][number],
  seed: number
): void {
  r.rect(shelf.x, shelf.y, shelf.width, 3, C.wood);
  r.rect(shelf.x, shelf.y + 3, shelf.width, 1, C.woodD);
  drawShelfBooks(r, shelf.x + 2, shelf.y, shelf.width * (shelf.plant ? 0.62 : 0.9), seed);
}

/** 切り口（壁と床の断面）の斜線 */
/**
 * 切り口（斜線）を描く。斜線の位置は (x − y) が 4 の倍数の画素で、切り口の矩形によらずそろえる
 * （originX・originY は部屋の左上。部屋のまわりを埋める paintSection の斜線と、部屋の切り口の斜線をつなげる）
 */
function drawCap(
  r: Raster,
  x: number,
  y: number,
  w: number,
  h: number,
  originX = 0,
  originY = 0
): void {
  r.rect(x, y, w, h, C.cap);
  for (let yy = y; yy < y + h; yy++) {
    const first = x + ((((yy - originY - (x - originX)) % 4) + 4) % 4);
    for (let xx = first; xx < x + w; xx += 4) r.rect(xx, yy, 1, 1, C.capD);
  }
}

/**
 * 部屋を拡大して描くときに、部屋のまわり（描く範囲全体）を断面の斜線で埋める。
 * 部屋の左上が (originX, originY) で、部屋の切り口の斜線とつながる
 */
export function paintSection(r: Raster, originX: number, originY: number): void {
  drawCap(r, 0, 0, r.width, r.height, originX, originY);
}

// ---------- 部屋全体 ----------

/**
 * 時間で変わらない部分（壁・床・家具・明かりの器具）を描き、明かりの一覧を返す。
 * 動く部分（窓・画面・ガーランド・植物・時計・ドア・レコード・水槽の水・犬）は animatedParts が毎フレーム重ねて描く
 */
export function paintStatic(r: Raster, layout: RoomLayout, time: TimeOfDay): Light[] {
  const { width: W, height: H, wallTop: capT, wallLeft: capS, floorY, backY: back } = layout;
  // 床の帯の下端（ナビの足の線の 5 ドット下。その下は床の切り口）
  const floorBottom = layout.walkY + 5;
  const floorH = floorBottom - floorY;
  const lights: Light[] = [];

  // 壁と腰板
  r.rect(0, 0, W, H, C.wall);
  for (let x = capS + 6; x < W - capS; x += 10) r.rect(x, capT, 1, floorY - capT, C.wall2);
  const wains = Math.round(floorY - Math.min(46, (floorY - capT) * 0.22));
  r.rect(capS, wains, W - capS * 2, floorY - wains, C.wall2);
  r.rect(capS, wains - 2, W - capS * 2, 2, C.trim);
  r.rect(capS, wains, W - capS * 2, 1, C.trimShade);
  for (let x = capS + 12; x < W - capS; x += 24)
    r.rect(x, wains + 4, 1, floorY - wains - 8, C.wallLine);
  r.rect(capS, floorY - 4, W - capS * 2, 4, C.trim);
  r.rect(capS, floorY - 1, W - capS * 2, 1, C.trimShade);

  // 床（少し上から見た板張り）
  for (let row = 0; row * 5 < floorH; row++) {
    const y = floorY + row * 5;
    r.rect(capS, y, W - capS * 2, Math.min(5, floorBottom - y), row % 2 ? C.floor2 : C.floor);
    r.rect(capS, y + 4, W - capS * 2, 1, C.floorLine);
    for (let x = capS + ((row * 17) % 30); x < W - capS; x += 30) r.rect(x, y, 1, 4, C.floorLine);
  }
  const win = find(layout, 'window');
  // 窓から床に落ちる光
  if (win && time !== 'night') {
    const lx = win.x + (time === 'evening' ? 30 : 10);
    r.poly(
      [
        [lx, floorY + 1],
        [lx + win.width, floorY + 1],
        [lx + win.width + 14, floorBottom - 2],
        [lx + 14, floorBottom - 2],
      ],
      time === 'evening' ? 0xf6cf98 : 0xf1e3c8,
      false,
      true
    );
  }
  const rug = layout.decor.rug;
  r.rect(rug.x, floorBottom - 10, rug.width, 6, C.rug);
  r.rect(rug.x, floorBottom - 8, rug.width, 1, C.rug2);
  r.rect(rug.x, floorBottom - 5, rug.width, 1, C.rugD);

  // 壁の飾り
  layout.decor.wallShelves.forEach((shelf, i) => {
    drawWallShelf(r, shelf, 5 + i * 7);
  });
  for (const poster of layout.decor.posters) drawPoster(r, poster);
  const hang = layout.decor.hangLamp;
  if (hang) drawHangLamp(r, hang.x, capT, hang.length);
  for (const bulb of garlandBulbs(layout)) {
    if (bulb.light) lights.push({ kind: 'lamp', x: bulb.x, y: bulb.y + 2, r: 26 });
  }

  // 床の家具
  const desk = find(layout, 'desk');
  if (desk) lights.push(...drawDesk(r, layout, desk));
  drawChair(r, layout);
  const shelf = find(layout, 'shelf');
  if (shelf) drawBookcase(r, shelf, back);
  const tank = find(layout, 'tank');
  if (tank) lights.push(drawTankStand(r, tank));
  const bed = find(layout, 'bed');
  if (bed) drawBed(r, layout, bed);
  const lamp = layout.decor.floorLamp;
  if (lamp) lights.push(drawFloorLamp(r, lamp.x, back));

  // 切り口
  drawCap(r, 0, 0, W, capT);
  drawCap(r, 0, 0, capS, H);
  drawCap(r, W - capS, 0, capS, H);
  drawCap(r, 0, floorBottom, W, H - floorBottom);
  r.rect(capS, capT, W - capS * 2, 1, C.ceilD);
  r.rect(capS, floorBottom, W - capS * 2, 1, C.capL);

  if (win)
    lights.push({ kind: 'win', x: win.x + win.width / 2, y: win.y + win.height / 2, r: 170 });
  return lights;
}

/**
 * 調べられる家具の絵の形に沿った、1 ドットの縁取りの画素（絵のすぐ外側）。
 * 椅子は、クリックすると机を調べるので、机に含める。飾りの家具・部屋に無い家具は空
 */
export function furnitureOutline(layout: RoomLayout, id: FurnitureId): { x: number; y: number }[] {
  const item = find(layout, id);
  if (!item || item.action === null) return [];
  const shape = new Raster(layout.width, layout.height);
  if (id === 'desk') {
    drawDesk(shape, layout, item);
    drawChair(shape, layout);
  } else if (id === 'shelf') drawBookcase(shape, item, layout.backY);
  else if (id === 'record') drawRecord(shape, item, null, false);
  else if (id === 'door') drawDoor(shape, item, false);
  else if (id === 'bed') drawBed(shape, layout, item);
  const painted = (x: number, y: number) =>
    x >= 0 && x < shape.width && y >= 0 && y < shape.height && shape.isPainted(x, y);
  const outline: { x: number; y: number }[] = [];
  for (let y = 0; y < shape.height; y++) {
    for (let x = 0; x < shape.width; x++) {
      if (painted(x, y)) continue;
      if (painted(x - 1, y) || painted(x + 1, y) || painted(x, y - 1) || painted(x, y + 1))
        outline.push({ x, y });
    }
  }
  return outline;
}

/** 毎フレーム描き直す部分 */
export function animatedParts(layout: RoomLayout, time: TimeOfDay): AnimatedPart[] {
  const parts: AnimatedPart[] = [];
  const win = find(layout, 'window');
  if (win) parts.push({ box: windowArea(win), paint: (r, t) => drawWindow(r, win, t, time) });
  if (find(layout, 'desk')) {
    parts.push({
      box: monitorScreenOf(layout),
      paint: (r, t) => drawMonitorScreen(r, layout, t),
    });
  }
  const g = layout.decor.garland;
  parts.push({
    box: { x: g.x0 - 1, y: g.y - 1, width: g.x1 - g.x0 + 3, height: 16 },
    paint: (r, t) => drawGarland(r, layout, t),
  });
  const plants = [floorPlantOf(layout), ...shelfPlantsOf(layout)].filter((p) => p !== null);
  for (const p of plants) {
    parts.push({
      box: plantBox(p.cx, p.by, p.big),
      paint: (r, t) => drawPlant(r, p.cx, p.by, t, p.big),
    });
  }
  const clock = layout.decor.clock;
  if (clock) {
    parts.push({
      box: { x: clock.x - 8, y: clock.y - 8, width: 17, height: 17 },
      paint: (r, _t, now) => drawClock(r, clock.x, clock.y, now),
    });
  }
  const door = find(layout, 'door');
  if (door)
    parts.push({ box: door, paint: (r, _t, live) => drawDoor(r, door, live.doorOpen ?? false) });
  const record = find(layout, 'record');
  if (record)
    parts.push({
      box: record,
      paint: (r, t, live) => drawRecord(r, record, t, live.playing ?? false),
    });
  const tank = find(layout, 'tank');
  if (tank) parts.push({ box: tankWater(tank), paint: (r, t) => drawTankWater(r, tank, t) });
  const { dog } = layout.decor;
  parts.push({ box: dogBox(dog), paint: (r, t) => drawDog(r, dog, t, time) });
  return parts;
}
