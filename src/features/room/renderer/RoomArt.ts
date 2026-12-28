import { type Gain, warnOnce } from '@/src/features/mascot';
import type { FurnitureId, RoomLayout } from '@/src/features/room/libs/layout';
import type { TimeOfDay } from '@/src/features/room/libs/timeOfDay';
import type { Theme } from '@/src/features/theme';
import { applyLighting, type GainMap, gainMap, lightingFor, lightSampler } from './lighting';
import {
  type AnimatedPart,
  animatedParts,
  furnitureOutline,
  paintSection,
  paintStatic,
  type RoomLive,
} from './paint';
import { Raster, SURFACE } from './raster';

/** 絵を決めるもの。テーマ（部屋の明るさ）と、窓の外の時刻 */
export type RoomScene = { theme: Theme; time: TimeOfDay };

/** キャンバス全体の大きさと、その中の部屋の左上（ドット）。部屋のまわりは断面の斜線で埋める */
export type RoomFrame = {
  fullWidth: number;
  fullHeight: number;
  originX: number;
  originY: number;
};

/** 止まった絵（動きを減らす設定）を描き直すきっかけ */
const stillKeyOf = ({ hour, minute, playing, doorOpen }: RoomLive): string =>
  [hour, minute, playing ? 'playing' : '', doorOpen ? 'open' : ''].join(':');

/** 家具の縁取りの色。壁と床のどちらでも見えるよう、暗い部屋では明るく、明るい部屋では濃くする */
export const OUTLINE_COLOR: Record<Theme, string> = { light: '#b84600', dark: '#ffd9a0' };

/**
 * 部屋の絵をキャンバスに描く。キャンバスは 1 ドット = 1 画素で、CSS で拡大して表示する（呼び出し側が大きさを決める）。
 * キャンバスは描く範囲全体（frame）を覆い、部屋は frame の origin に置いて、まわりを断面の斜線で埋める。
 *
 * 時間で変わらない部分は、部屋の大きさ・テーマ・時刻が変わったときだけ描き、明かりを掛けて覚えておく。
 * 毎フレームは、動く部分（animatedParts）の範囲だけを、下地に戻してから描き直して写す
 */
export class RoomArt {
  private readonly ctx: CanvasRenderingContext2D | null;
  private key = '';
  /** 時間で変わらない部分（明かりを掛ける前） */
  private base: Raster | null = null;
  /** base に動く部分を重ねたもの（明かりを掛ける前） */
  private work: Raster | null = null;
  /** 明かりを掛けた、キャンバスへ写す絵 */
  private lit: ImageData | null = null;
  private gains: GainMap | null = null;
  private sampler: ((x: number, y: number) => Gain) | null = null;
  private parts: AnimatedPart[] = [];
  private frame: RoomFrame | null = null;
  /** 動きを減らす設定で、最後に描いた時計の分と家具の様子（同じなら描き直さない） */
  private stillKey = '';
  /** 今縁取っている家具 */
  private outlineKey = '';
  /** 家具ごとの縁取りの画素（部屋の配置が変わるまで使い回す） */
  private readonly outlines = new Map<FurnitureId, { x: number; y: number }[]>();

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d');
    // 描けなくてもボタンと吹き出しは使えるので止めない。原因を追えるよう 1 回だけ残す
    if (!this.ctx) warnOnce('room-art', '2D のキャンバスを使えないため、部屋の絵を描きません');
  }

  /**
   * 描く。t は秒で、null なら止まった絵（動きを減らす設定）。highlighted の家具は、明かりを掛けた絵の上に縁取りを重ねる。
   * 止まった絵は、部屋・テーマ・時刻・時計の分・家具の様子（live）・縁取る家具が変わったときだけ描き直す
   */
  draw(
    layout: RoomLayout,
    frame: RoomFrame,
    scene: RoomScene,
    t: number | null,
    live: RoomLive,
    highlighted: readonly FurnitureId[]
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const outlineKey = highlighted.join(':');
    const outlineChanged = outlineKey !== this.outlineKey;
    this.outlineKey = outlineKey;
    const key = [
      layout.width,
      layout.height,
      frame.fullWidth,
      frame.fullHeight,
      frame.originX,
      frame.originY,
      scene.theme,
      scene.time,
    ].join(':');
    if (key !== this.key || !this.base || !this.work || !this.lit) {
      this.frame = frame;
      this.rebuild(ctx, layout, scene, key, t, live);
      this.strokeOutlines(ctx, layout, frame, scene.theme, highlighted);
      return;
    }
    const still = stillKeyOf(live);
    if (t === null && still === this.stillKey && !outlineChanged) return;
    this.stillKey = t === null ? still : '';
    for (const part of this.parts) this.paintPart(part, t, live);
    if (outlineChanged) {
      // 前の縁取りを消す
      ctx.putImageData(this.lit, frame.originX, frame.originY);
    } else {
      for (const part of this.parts) {
        const b = part.box;
        ctx.putImageData(this.lit, frame.originX, frame.originY, b.x, b.y, b.width, b.height);
      }
    }
    // 動く部分（モニター・植物など）を写し直したところも、もう一度縁取る
    this.strokeOutlines(ctx, layout, frame, scene.theme, highlighted);
  }

  private strokeOutlines(
    ctx: CanvasRenderingContext2D,
    layout: RoomLayout,
    frame: RoomFrame,
    theme: Theme,
    highlighted: readonly FurnitureId[]
  ): void {
    ctx.fillStyle = OUTLINE_COLOR[theme];
    for (const id of highlighted) {
      const outline = this.outlines.get(id) ?? furnitureOutline(layout, id);
      this.outlines.set(id, outline);
      for (const { x, y } of outline) {
        if (this.work?.surfaceAt(x, y) === SURFACE.creature) continue;
        ctx.fillRect(frame.originX + x, frame.originY + y, 1, 1);
      }
    }
  }

  /**
   * 今の絵（テーマ・時刻）の明かりで、部屋の (x, y) の画素（部屋のドット）に掛ける倍率を返す関数。
   * 部屋の上に描くナビを、その場所の部屋と同じ明るさにするため。まだ描いていなければ null
   */
  lightAt(): ((x: number, y: number) => Gain) | null {
    return this.sampler;
  }

  private rebuild(
    ctx: CanvasRenderingContext2D,
    layout: RoomLayout,
    scene: RoomScene,
    key: string,
    t: number | null,
    live: RoomLive
  ): void {
    const { width, height } = layout;
    const frame = this.frame ?? { fullWidth: width, fullHeight: height, originX: 0, originY: 0 };
    this.key = key;
    this.outlines.clear();
    this.canvas.width = frame.fullWidth;
    this.canvas.height = frame.fullHeight;
    const base = new Raster(width, height);
    const lit = lightingFor(scene.theme, scene.time);
    const lights = paintStatic(base, layout, scene.time);
    this.gains = gainMap(width, height, lit, lights);
    this.sampler = lightSampler(lit, lights);
    // 部屋のまわり（拡大して描くときの余り）を断面の斜線で埋める。部屋の明かりを部屋の位置だけずらして同じように掛ける
    // （掛けないと、ガーランドやランプに照らされた部屋の切り口と、その外の斜線の境目で明るさが段になる）
    if (frame.fullWidth > width || frame.fullHeight > height) {
      const section = new Raster(frame.fullWidth, frame.fullHeight);
      paintSection(section, frame.originX, frame.originY);
      const out = new ImageData(frame.fullWidth, frame.fullHeight);
      applyLighting(
        section,
        out.data,
        { x: 0, y: 0, width: frame.fullWidth, height: frame.fullHeight },
        gainMap(
          frame.fullWidth,
          frame.fullHeight,
          lit,
          lights.map((light) => ({
            ...light,
            x: light.x + frame.originX,
            y: light.y + frame.originY,
          }))
        )
      );
      ctx.putImageData(out, 0, 0);
    }
    this.parts = animatedParts(layout, scene.time);
    this.base = base;
    this.work = new Raster(width, height);
    this.work.copyFrom(base, { x: 0, y: 0, width, height });
    this.lit = new ImageData(width, height);
    for (const part of this.parts) {
      this.work.setClip(part.box);
      part.paint(this.work, t, live);
    }
    this.work.setClip(null);
    applyLighting(this.work, this.lit.data, { x: 0, y: 0, width, height }, this.gains);
    this.stillKey = t === null ? stillKeyOf(live) : '';
    ctx.putImageData(this.lit, frame.originX, frame.originY);
  }

  private paintPart(part: AnimatedPart, t: number | null, live: RoomLive): void {
    const { base, work, lit } = this;
    if (!base || !work || !lit) return;
    work.copyFrom(base, part.box);
    work.setClip(part.box);
    part.paint(work, t, live);
    work.setClip(null);
    applyLighting(work, lit.data, part.box, this.gains);
  }
}
