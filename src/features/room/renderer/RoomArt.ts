import { warnOnce } from '@/src/features/mascot';
import type { RoomLayout } from '@/src/features/room/libs/layout';
import type { TimeOfDay } from '@/src/features/room/libs/timeOfDay';
import type { Theme } from '@/src/features/theme';
import { applyLighting, type Light, lightingFor } from './lighting';
import { type AnimatedPart, animatedParts, type ClockTime, paintStatic } from './paint';
import { Raster } from './raster';

/** 絵を決めるもの。テーマ（部屋の明るさ）と、窓の外の時刻 */
export type RoomScene = { theme: Theme; time: TimeOfDay };

/**
 * 部屋の絵をキャンバスに描く。キャンバスは 1 ドット = 1 画素で、CSS で拡大して表示する（呼び出し側が大きさを決める）。
 *
 * 時間で変わらない部分は、部屋の大きさ・テーマ・時刻が変わったときだけ描き、明かりを掛けて覚えておく。
 * 毎フレームは、動く部分（窓・画面・ガーランド・植物・時計）の範囲だけを、下地に戻してから描き直して写す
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
  private lights: Light[] = [];
  private parts: AnimatedPart[] = [];
  private scene: RoomScene | null = null;
  /** 動きを減らす設定で、最後に描いた時計の分（同じなら描き直さない） */
  private stillKey = '';

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d');
    // 描けなくてもボタンと吹き出しは使えるので止めない。原因を追えるよう 1 回だけ残す
    if (!this.ctx) warnOnce('room-art', '2D のキャンバスを使えないため、部屋の絵を描きません');
  }

  /**
   * 描く。t は秒で、null なら止まった絵（動きを減らす設定）。
   * 止まった絵は、部屋・テーマ・時刻・時計の分が変わったときだけ描き直す
   */
  draw(layout: RoomLayout, scene: RoomScene, t: number | null, clock: ClockTime): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const key = `${layout.width}x${layout.height}:${scene.theme}:${scene.time}`;
    if (key !== this.key || !this.base || !this.work || !this.lit) {
      this.rebuild(ctx, layout, scene, key, t, clock);
      return;
    }
    const still = `${clock.hour}:${clock.minute}`;
    if (t === null && still === this.stillKey) return;
    this.stillKey = t === null ? still : '';
    for (const part of this.parts) this.paintPart(part, t, clock);
    for (const part of this.parts) {
      const b = part.box;
      ctx.putImageData(this.lit, 0, 0, b.x, b.y, b.width, b.height);
    }
  }

  private rebuild(
    ctx: CanvasRenderingContext2D,
    layout: RoomLayout,
    scene: RoomScene,
    key: string,
    t: number | null,
    clock: ClockTime
  ): void {
    const { width, height } = layout;
    this.key = key;
    this.scene = scene;
    this.canvas.width = width;
    this.canvas.height = height;
    const base = new Raster(width, height);
    this.lights = paintStatic(base, layout, scene.time);
    this.parts = animatedParts(layout, scene.time);
    this.base = base;
    this.work = new Raster(width, height);
    this.work.copyFrom(base, { x: 0, y: 0, width, height });
    this.lit = new ImageData(width, height);
    for (const part of this.parts) {
      this.work.setClip(part.box);
      part.paint(this.work, t, clock);
    }
    this.work.setClip(null);
    applyLighting(
      this.work,
      this.lit.data,
      { x: 0, y: 0, width, height },
      lightingFor(scene.theme, scene.time),
      this.lights
    );
    this.stillKey = t === null ? `${clock.hour}:${clock.minute}` : '';
    ctx.putImageData(this.lit, 0, 0);
  }

  private paintPart(part: AnimatedPart, t: number | null, clock: ClockTime): void {
    const { base, work, lit, scene } = this;
    if (!base || !work || !lit || !scene) return;
    work.copyFrom(base, part.box);
    work.setClip(part.box);
    part.paint(work, t, clock);
    work.setClip(null);
    applyLighting(work, lit.data, part.box, lightingFor(scene.theme, scene.time), this.lights);
  }
}
