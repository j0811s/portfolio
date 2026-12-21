import type { Gain } from '@/src/features/mascot';
import type { TimeOfDay } from '@/src/features/room/libs/timeOfDay';
import type { Theme } from '@/src/features/theme';
import type { Box, Raster } from './raster';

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

/** 何も変えない明るさ（ライトの昼）か */
export const isNeutral = (lit: Lighting): boolean =>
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

/**
 * src の box の範囲に明かりを掛けて、out（キャンバスへ写す RGBA）に書く。光る画素はそのまま写す
 */
export function applyLighting(
  src: Raster,
  out: Uint8ClampedArray,
  box: Box,
  lit: Lighting,
  lights: readonly Light[]
): void {
  const { width, data, emissive } = src;
  const x0 = Math.max(0, box.x);
  const y0 = Math.max(0, box.y);
  const x1 = Math.min(width, box.x + box.width);
  const y1 = Math.min(src.height, box.y + box.height);
  if (isNeutral(lit)) {
    for (let y = y0; y < y1; y++) {
      out.set(data.subarray((y * width + x0) * 4, (y * width + x1) * 4), (y * width + x0) * 4);
    }
    return;
  }
  // 範囲に届く明かりだけを見る
  const near = activeLights(lights, lit).filter(
    (l) => l.x + l.r > x0 && l.x - l.r < x1 && l.y + l.r > y0 && l.y - l.r < y1
  );
  const gain: [number, number, number] = [0, 0, 0];
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const p = y * width + x;
      const i = p * 4;
      if (emissive[p]) {
        out[i] = data[i];
        out[i + 1] = data[i + 1];
        out[i + 2] = data[i + 2];
        out[i + 3] = 255;
        continue;
      }
      gainAt(lit.amb, near, x, y, gain);
      out[i] = data[i] * gain[0];
      out[i + 1] = data[i + 1] * gain[1];
      out[i + 2] = data[i + 2] * gain[2];
      out[i + 3] = 255;
    }
  }
}
