import { floorGain, type Gain } from '@/src/features/mascot';
import type { TimeOfDay } from '@/src/features/room/libs/timeOfDay';
import type { Theme } from '@/src/features/theme';
import { type Box, type Raster, SURFACE } from './raster';

/** 部屋の明かり。kind で色が決まる（lamp: 電球の暖色、mon: 画面の青、win: 窓の外の光） */
export type Light = { kind: 'lamp' | 'mon' | 'win'; x: number; y: number; r: number };

/** テーマと時刻ごとの明るさ。amb は部屋全体に掛ける RGB の倍率、ほかは明かりの強さ（null は消えている） */
export type Lighting = {
  amb: readonly [number, number, number];
  win: readonly [number, number, number] | null;
  lamp: number | null;
  mon: number | null;
};

/**
 * テーマ（ライト: 明るい部屋、ダーク: 暗い部屋に電球・画面・ガーランドが灯る）と、窓の外の時刻から明るさを決める。
 * ライトの昼は何も掛けない
 */
export function lightingFor(theme: Theme, time: TimeOfDay): Lighting {
  if (theme === 'light') {
    if (time === 'day') return { amb: [1, 1, 1], win: null, lamp: null, mon: null };
    if (time === 'evening')
      return { amb: [1, 0.95, 0.88], win: [1, 0.55, 0.3], lamp: null, mon: null };
    return { amb: [0.93, 0.9, 0.84], win: null, lamp: 0.35, mon: null };
  }
  if (time === 'day') return { amb: [0.42, 0.44, 0.5], win: [1, 1, 1], lamp: 0.55, mon: 0.5 };
  if (time === 'evening')
    return { amb: [0.3, 0.28, 0.34], win: [1.1, 0.62, 0.36], lamp: 0.8, mon: 0.6 };
  return { amb: [0.16, 0.17, 0.24], win: [0.32, 0.38, 0.6], lamp: 1, mon: 0.8 };
}

/** 電球と画面の光の色 */
const LAMP_COLOR = [1.15, 0.82, 0.45] as const;
const MONITOR_COLOR = [0.55, 0.85, 1.25] as const;
/** 明るさを 4 段階にするときの 4×4 のディザ（ドット絵らしく、光の輪を網点でぼかす） */
const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
].map((row) => row.map((v) => (v + 0.5) / 16));
/** 明るくしすぎない上限（白飛びを防ぐ） */
const MAX_GAIN = 1.15;
/** 生き物の明るさ（輝度）の下限。暗い部屋でも、白い体が床に埋もれない */
const CREATURE_FLOOR = 0.6;

type ActiveLight = { x: number; y: number; r: number; color: readonly number[]; s: number };

const activeLights = (lights: readonly Light[], lit: Lighting): ActiveLight[] => {
  const active: ActiveLight[] = [];
  for (const light of lights) {
    if (light.kind === 'win' && lit.win) active.push({ ...light, color: lit.win, s: 1 });
    else if (light.kind === 'lamp' && lit.lamp)
      active.push({ ...light, color: LAMP_COLOR, s: lit.lamp });
    else if (light.kind === 'mon' && lit.mon)
      active.push({ ...light, color: MONITOR_COLOR, s: lit.mon });
  }
  return active;
};

/**
 * (x, y) の画素に掛ける RGB の倍率を out に書く（上限 MAX_GAIN）。部屋全体の明るさに、届く明かりを足す。
 * 光の輪は 4 段階にして、段の境目を 4×4 のディザでぼかす
 */
const gainAt = (
  amb: Lighting['amb'],
  near: readonly ActiveLight[],
  x: number,
  y: number,
  out: [number, number, number]
): void => {
  const bayer = BAYER[y & 3][x & 3];
  let lr = amb[0];
  let lg = amb[1];
  let lb = amb[2];
  for (const l of near) {
    const dx = x + 0.5 - l.x;
    const dy = y + 0.5 - l.y;
    const dd = dx * dx + dy * dy;
    if (dd >= l.r * l.r) continue;
    const c = (1 - Math.sqrt(dd) / l.r) ** 1.6 * l.s;
    const q = Math.floor(c * 4 + bayer) / 4;
    if (q <= 0) continue;
    lr += l.color[0] * q * 0.7;
    lg += l.color[1] * q * 0.7;
    lb += l.color[2] * q * 0.7;
  }
  out[0] = Math.min(lr, MAX_GAIN);
  out[1] = Math.min(lg, MAX_GAIN);
  out[2] = Math.min(lb, MAX_GAIN);
};

const isNeutral = (lit: Lighting): boolean =>
  lit.amb[0] === 1 && lit.amb[1] === 1 && lit.amb[2] === 1 && !lit.win && !lit.lamp && !lit.mon;

/**
 * 部屋の (x, y) の画素（部屋のドット）に掛ける RGB の倍率を返す関数。applyLighting と同じ明かり・同じディザなので、
 * 部屋の上に重ねて描くもの（ナビ）を、その場所の部屋と同じ明るさにできる
 */
export function lightSampler(
  lit: Lighting,
  lights: readonly Light[]
): (x: number, y: number) => Gain {
  const active = activeLights(lights, lit);
  return (x, y) => {
    const out: [number, number, number] = [0, 0, 0];
    gainAt(lit.amb, active, x, y, out);
    return out;
  };
}

/** 部屋の画素ごとの RGB の倍率（左上から、1 画素に 3 つ） */
export type GainMap = Float64Array;

/**
 * 部屋の全部の画素の倍率。明かりは動かないので、部屋・テーマ・時刻が変わったときだけ作って使い回す。
 * 何も掛けない明るさ（ライトの昼）なら null
 */
export function gainMap(
  width: number,
  height: number,
  lit: Lighting,
  lights: readonly Light[]
): GainMap | null {
  if (isNeutral(lit)) return null;
  const active = activeLights(lights, lit);
  const gains = new Float64Array(width * height * 3);
  const gain: [number, number, number] = [0, 0, 0];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      gainAt(lit.amb, active, x, y, gain);
      gains.set(gain, (y * width + x) * 3);
    }
  }
  return gains;
}

/** 生き物の画素 p に掛ける倍率。ディザの 1 周期（4×4）をならし、小さい体が網点で崩れないようにする */
const creatureGain = (gains: GainMap, width: number, p: number): Gain => {
  const sum: [number, number, number] = [0, 0, 0];
  for (let dy = 0; dy < 4; dy++) {
    for (let dx = 0; dx < 4; dx++) {
      const i = (p + dy * width + dx) * 3;
      sum[0] += gains[i];
      sum[1] += gains[i + 1];
      sum[2] += gains[i + 2];
    }
  }
  return floorGain([sum[0] / 16, sum[1] / 16, sum[2] / 16], CREATURE_FLOOR);
};

/**
 * src の box の範囲に明かり（src と同じ大きさの gainMap）を掛けて、out（キャンバスへ写す RGBA）に書く。
 * 光る画素はそのまま写し、生き物の画素は CREATURE_FLOOR より暗くしない
 */
export function applyLighting(
  src: Raster,
  out: Uint8ClampedArray,
  box: Box,
  gains: GainMap | null
): void {
  const { width, data, surface } = src;
  const x0 = Math.max(0, box.x);
  const y0 = Math.max(0, box.y);
  const x1 = Math.min(width, box.x + box.width);
  const y1 = Math.min(src.height, box.y + box.height);
  for (let y = y0; y < y1; y++) {
    const row = y * width;
    out.set(data.subarray((row + x0) * 4, (row + x1) * 4), (row + x0) * 4);
    if (!gains) continue;
    for (let p = row + x0; p < row + x1; p++) {
      if (surface[p] === SURFACE.emissive) continue;
      let red = gains[p * 3];
      let green = gains[p * 3 + 1];
      let blue = gains[p * 3 + 2];
      if (surface[p] === SURFACE.creature) [red, green, blue] = creatureGain(gains, width, p);
      out[p * 4] = data[p * 4] * red;
      out[p * 4 + 1] = data[p * 4 + 1] * green;
      out[p * 4 + 2] = data[p * 4 + 2] * blue;
    }
  }
}
