import {
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  MathUtils,
  Mesh,
  MeshToonMaterial,
  OrthographicCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { FaceController } from '@/src/features/mascot/libs/faceController';
import { FACE_BITMAPS, type FaceName, loadingBitmap } from '@/src/features/mascot/libs/faces';
import {
  cellsFor,
  devicePxPerDot,
  eyeOffset,
  type MascotSize,
  normalizePointer,
  TURN_RAD_PER_STEP,
  turnStep,
} from '@/src/features/mascot/libs/grid';
import type { IdleTracker } from '@/src/features/mascot/libs/idle';
import { paletteFor } from '@/src/features/mascot/libs/palette';
import { readSilhouette, type Silhouette, boltX } from '@/src/features/mascot/libs/silhouette';
import type { Theme } from '@/src/features/theme';

/** RobotRenderer に渡す設定 */
export type RobotRendererOptions = {
  size: MascotSize;
  theme: Theme;
  reducedMotion: boolean;
  faces: FaceController;
  idle: IdleTracker;
  onFaceChange: (face: FaceName | 'sleep') => void;
};

/** 見本の遠近カメラ（fov 32・距離 3.2）と同じ、カメラに写る高さ */
const VIEW_HEIGHT = 2 * 3.2 * Math.tan(MathUtils.degToRad(16));
const FRAME_MS = 1000 / 15;
const REDUCED_FRAME_MS = 500;
/** 60Hz の rAF の揺らぎで 1 フレーム見送らないための余裕 */
const FRAME_SLACK_MS = 1;
const JUMP_MS = 550;
const JUMP_HEIGHT = 0.55;
const LOADING_STEP_MS = 250;
const BLINK_PERIOD_S = 3.6;
const BLINK_S = 0.12;
const EYE_XS = [-0.2, 0.2] as const;
const EYE_Y = 0.08;
const FACE_Z = 0.53;
const SCREEN_Y = 0.04;
const FOOT_XS = [-0.28, 0.28] as const;
const ANTENNA_X = 0.35;
/** 眠っているときの視線（見本の値） */
const SLEEP_NY = 0.3;
const SLEEP_EYE_DROP = 0.04;

let warned = false;
function warnOnce(message: string): void {
  if (warned) return;
  warned = true;
  console.warn(`[mascot] ${message}`);
}

/**
 * ドット絵のロボットを描くレンダラー。
 * 体だけを WebGL で粗い解像度に描き、表示用の 2D キャンバスに整数倍で写してから、
 * 足・耳のボルト・アンテナ・顔の画面の中身をドットのブロックで描き足す。
 */
export class RobotRenderer {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly glCanvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext;
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 50);
  private readonly robot = new Group();
  private readonly bodyGeometry = new RoundedBoxGeometry(1.2, 1.05, 1.0, 4, 0.14);
  private readonly screenGeometry = new RoundedBoxGeometry(0.96, 0.74, 0.04, 4, 0.03);
  private readonly bodyMaterial = new MeshToonMaterial();
  private readonly screenMaterial = new MeshToonMaterial();
  private readonly light = new DirectionalLight(0xffffff, 1.4);
  private readonly projected = new Vector3();
  private readonly glowColor = new Color();
  private readonly antennaOffColor = new Color();
  private readonly antennaColor = new Color();

  private faces: FaceController;
  private idle: IdleTracker;
  private onFaceChange: (face: FaceName | 'sleep') => void;
  private reducedMotion: boolean;
  private colors = { dark: '', glow: '', dim: '' };

  private cells = 0;
  private dpr = 1;
  private pxPerDot = 1;
  private unit = 1;
  private raw = new Uint8Array(0);
  private rgba = new Uint8ClampedArray(0);

  private pointer: { x: number; y: number } | null = null;
  /** キャンバスの中心（クライアント座標）。毎フレーム測らないよう、大きさとウィンドウが変わったときに測り直す */
  private center = { cx: 0, cy: 0 };
  /** ジャンプでキャンバス要素を上へ動かしている量（CSS px） */
  private liftCss = 0;
  private jumpAt: number | null = null;
  private lastFace: FaceName | 'sleep' | null = null;
  private lastDrawAt = Number.NEGATIVE_INFINITY;
  private raf: number | null = null;
  private started = false;
  private contextLost = false;
  private disposed = false;

  private constructor(
    private readonly canvas: HTMLCanvasElement,
    ctx: CanvasRenderingContext2D,
    glCanvas: HTMLCanvasElement,
    gl: WebGL2RenderingContext,
    renderer: WebGLRenderer,
    options: RobotRendererOptions
  ) {
    this.ctx = ctx;
    this.glCanvas = glCanvas;
    this.gl = gl;
    this.renderer = renderer;
    this.faces = options.faces;
    this.idle = options.idle;
    this.onFaceChange = options.onFaceChange;
    this.reducedMotion = options.reducedMotion;

    renderer.setPixelRatio(1);
    renderer.setClearColor(0x000000, 0);

    this.scene.add(new HemisphereLight(0xffffff, 0x888899, 1.6));
    this.light.position.set(0, 0.6, 4);
    this.scene.add(this.light);
    const screen = new Mesh(this.screenGeometry, this.screenMaterial);
    screen.position.set(0, SCREEN_Y, 0.495);
    this.robot.add(new Mesh(this.bodyGeometry, this.bodyMaterial), screen);
    this.scene.add(this.robot);
    this.camera.position.set(0, 0.05, 10);
    this.camera.lookAt(0, 0.05, 0);

    glCanvas.addEventListener('webglcontextlost', this.handleContextLost);
    glCanvas.addEventListener('webglcontextrestored', this.handleContextRestored);
    document.addEventListener('visibilitychange', this.handleVisibility);
    window.addEventListener('resize', this.handleResize);

    this.applyTheme(options.theme);
    this.applySize(options.size);
  }

  /** レンダラーを作る。WebGL が使えなければ null を返す（console.warn は 1 回だけ） */
  static create(canvas: HTMLCanvasElement, options: RobotRendererOptions): RobotRenderer | null {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      warnOnce('2D キャンバスが使えないため表示しません');
      return null;
    }
    // three は WebGL2 だけに対応する。作成に失敗すると three が console.error を出すため、先に自分で確かめる
    const glCanvas = document.createElement('canvas');
    const gl = glCanvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      preserveDrawingBuffer: false,
    });
    if (!gl) {
      warnOnce('WebGL2 が使えないため表示しません');
      return null;
    }
    try {
      const renderer = new WebGLRenderer({
        canvas: glCanvas,
        context: gl,
        alpha: true,
        antialias: false,
        preserveDrawingBuffer: false,
      });
      return new RobotRenderer(canvas, ctx, glCanvas, gl, renderer, options);
    } catch (error) {
      warnOnce(`WebGL の初期化に失敗したため表示しません: ${String(error)}`);
      return null;
    }
  }

  /** 表示用キャンバスの大きさと、体を描く粗い描画バッファを作り直す */
  setSize(size: MascotSize): void {
    if (this.disposed) return;
    this.applySize(size);
    this.redraw();
  }

  /** テーマの色に切り替える */
  setTheme(theme: Theme): void {
    if (this.disposed) return;
    this.applyTheme(theme);
    this.redraw();
  }

  /** 動きを減らす設定を切り替える */
  setReducedMotion(reduced: boolean): void {
    if (this.disposed) return;
    this.reducedMotion = reduced;
    this.redraw();
  }

  /** 最後のポインターの位置（クライアント座標）を記録する */
  setPointer(clientX: number, clientY: number): void {
    if (this.disposed) return;
    this.pointer = { x: clientX, y: clientY };
  }

  /** ジャンプを始める。ジャンプ中なら何もしない */
  jump(now: number): void {
    if (this.disposed) return;
    if (this.jumpAt !== null && now - this.jumpAt < JUMP_MS) return;
    this.jumpAt = now;
  }

  /** 描画のループを始める */
  start(): void {
    this.started = true;
    this.sync();
  }

  /** 描画のループを止める */
  stop(): void {
    this.started = false;
    this.sync();
  }

  /** ループ・イベント・ジオメトリ・マテリアル・レンダラーを解放する */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.sync();
    this.glCanvas.removeEventListener('webglcontextlost', this.handleContextLost);
    this.glCanvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    window.removeEventListener('resize', this.handleResize);
    this.bodyGeometry.dispose();
    this.screenGeometry.dispose();
    this.bodyMaterial.dispose();
    this.screenMaterial.dispose();
    this.light.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  private handleContextLost = (event: Event): void => {
    event.preventDefault();
    this.contextLost = true;
    this.sync();
  };

  private handleContextRestored = (): void => {
    this.contextLost = false;
    this.sync();
  };

  private handleVisibility = (): void => {
    this.sync();
  };

  private handleResize = (): void => {
    this.measureCenter();
  };

  /** キャンバスの位置を測り直す（マスコットの置き場所を外から動かしたときに呼ぶ） */
  remeasure(): void {
    if (this.disposed) return;
    this.measureCenter();
  }

  private measureCenter(): void {
    // getBoundingClientRect は transform を含むので、ジャンプ中に測ってもジャンプしていない位置にする
    const rect = this.canvas.getBoundingClientRect();
    this.center = { cx: rect.left + rect.width / 2, cy: rect.top + rect.height / 2 + this.liftCss };
  }

  /**
   * ジャンプの高さ（ドット数）だけキャンバス要素を上へ動かす。
   * 描画バッファの中で跳ぶと、大きさの決まったキャンバスからアンテナや頭が切れるため。
   * 移動量は整数のデバイスピクセルにして、ドットを画面のピクセルにそろえたままにする
   */
  private applyLift(dotsUp: number): void {
    const liftCss = (dotsUp * this.pxPerDot) / this.dpr;
    if (liftCss === this.liftCss) return;
    this.liftCss = liftCss;
    this.canvas.style.transform = liftCss === 0 ? '' : `translateY(${-liftCss}px)`;
  }

  /** ループを回すべきかに合わせて rAF を始める・止める（二重には登録しない） */
  private sync(): void {
    const shouldRun =
      this.started && !this.disposed && !this.contextLost && document.visibilityState === 'visible';
    if (shouldRun && this.raf === null) {
      this.lastDrawAt = Number.NEGATIVE_INFINITY;
      this.raf = requestAnimationFrame(this.tick);
    } else if (!shouldRun && this.raf !== null) {
      cancelAnimationFrame(this.raf);
      this.raf = null;
    }
  }

  private tick = (): void => {
    this.raf = requestAnimationFrame(this.tick);
    const now = performance.now();
    const interval = this.reducedMotion ? REDUCED_FRAME_MS : FRAME_MS;
    if (now - this.lastDrawAt < interval - FRAME_SLACK_MS) return;
    this.lastDrawAt = now;
    this.draw(now);
  };

  /** 設定が変わったときに、次の描画を待たずに描き直す */
  private redraw(): void {
    if (this.disposed || this.contextLost) return;
    this.draw(performance.now());
  }

  private applyTheme(theme: Theme): void {
    const palette = paletteFor(theme);
    this.bodyMaterial.color.set(palette.body);
    this.screenMaterial.color.set(palette.screen);
    this.glowColor.set(palette.glow);
    const screen = new Color(palette.screen);
    this.antennaOffColor.copy(screen).lerp(this.glowColor, 0.06);
    this.colors = {
      dark: palette.dark,
      glow: palette.glow,
      dim: `#${this.glowColor.clone().lerp(screen, 0.7).getHexString()}`,
    };
  }

  private applySize(size: MascotSize): void {
    const cells = cellsFor(size);
    this.cells = cells;
    const dpr = window.devicePixelRatio || 1;
    this.dpr = dpr;
    this.pxPerDot = devicePxPerDot(dpr);
    this.unit = VIEW_HEIGHT / cells;

    // 1 ドットを整数のデバイスピクセルにするため、CSS の大きさは描画バッファ ÷ dpr にする
    // （dpr 1・1.5・2 ではちょうど size px。dpr 1.25 では 80→96px・60→72px、1.75 では 80→約 91px と大きさは変わるが、ドットの大きさはそろう）
    const cssPx = `${(cells * this.pxPerDot) / dpr}px`;
    this.canvas.width = cells * this.pxPerDot;
    this.canvas.height = cells * this.pxPerDot;
    this.canvas.style.width = cssPx;
    this.canvas.style.height = cssPx;
    this.measureCenter();

    this.renderer.setSize(cells, cells, false);
    this.raw = new Uint8Array(cells * cells * 4);
    this.rgba = new Uint8ClampedArray(cells * cells * 4);

    const half = (cells * this.unit) / 2;
    this.camera.left = -half;
    this.camera.right = half;
    this.camera.top = half;
    this.camera.bottom = -half;
    this.camera.updateProjectionMatrix();
  }

  /** 体の座標の点をドットのマス目の座標に写す */
  private toCell(x: number, y: number, z: number): { x: number; y: number } {
    const v = this.projected.set(x, y, z).applyMatrix4(this.robot.matrixWorld).project(this.camera);
    return { x: ((v.x + 1) / 2) * this.cells, y: ((1 - v.y) / 2) * this.cells };
  }

  /** 長さをドット数にする（1 以上） */
  private dots(length: number): number {
    return Math.max(1, Math.round(length / this.unit));
  }

  /** 体だけを描き、アルファを 1 回読んで上を 0 行目にそろえたシルエットを返す */
  private renderBody(): Silhouette {
    const { cells, gl } = this;
    this.renderer.render(this.scene, this.camera);
    // preserveDrawingBuffer: false でも、描いた直後の同じタスクの中なら読める
    gl.readPixels(0, 0, cells, cells, gl.RGBA, gl.UNSIGNED_BYTE, this.raw);
    const rowBytes = cells * 4;
    for (let y = 0; y < cells; y++) {
      const from = (cells - 1 - y) * rowBytes;
      this.rgba.set(this.raw.subarray(from, from + rowBytes), y * rowBytes);
    }
    return readSilhouette(this.rgba, cells, cells);
  }

  private draw(now: number): void {
    const { ctx, cells, pxPerDot: s, reducedMotion: reduced } = this;
    const t = now / 1000;

    // 表情があるときはそちらを出す（表情のきっかけで操作が記録され、起きるため）
    const face = this.faces.current(now);
    const sleeping = face === 'eyes' && this.idle.isAsleep(now);
    const shown = sleeping ? 'sleep' : face;
    if (shown !== this.lastFace) {
      this.lastFace = shown;
      this.onFaceChange(shown);
    }

    let nx = 0;
    let ny = 0;
    if (sleeping) {
      ny = SLEEP_NY;
    } else if (!reduced && this.pointer) {
      ({ nx, ny } = normalizePointer(this.pointer.x, this.pointer.y, this.center, {
        w: window.innerWidth,
        h: window.innerHeight,
      }));
    }

    const jt = this.jumpAt === null ? -1 : (now - this.jumpAt) / JUMP_MS;
    const jumpSin = !reduced && jt >= 0 && jt <= 1 ? Math.sin(jt * Math.PI) : 0;
    const bob = !reduced && Math.sin(t * (sleeping ? 1.2 : 2.4)) > 0 ? 1 : 0;
    // ジャンプはキャンバス要素ごと動かす（applyLift）。キャンバスの中では、屈伸で体だけを 1 ドット沈める（足は動かさない）
    this.applyLift(Math.round((jumpSin * JUMP_HEIGHT) / this.unit));
    const bodyOff = jumpSin > 0 ? 0 : bob;

    const step = sleeping || reduced ? 0 : turnStep(nx);
    const rotY = step * TURN_RAD_PER_STEP;
    this.robot.rotation.y = rotY;
    this.robot.updateMatrixWorld(true);

    const silhouette = this.renderBody();

    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.imageSmoothingEnabled = false;
    const put = (x: number, y: number, w: number, h: number, color: string, off = bodyOff) => {
      ctx.fillStyle = color;
      ctx.fillRect(x * s, (y + off) * s, w * s, h * s);
    };

    // 足（体の後ろ）: 体の下端のすぐ下から。屈伸では沈んだ体に隠れる
    const footW = Math.max(2, this.dots(0.3));
    const footH = Math.max(2, this.dots(0.16));
    for (const fx of FOOT_XS) {
      const p = this.toCell(fx, -0.62, 0.05);
      const mid = Math.floor(p.x);
      let bottom = cells - 1;
      while (bottom > 0 && !silhouette.filled(mid, bottom)) bottom--;
      put(Math.round(p.x - footW / 2), bottom + 1, footW, footH, this.colors.dark, 0);
    }

    // 耳のボルト: 正面は体の端の外側（体の後ろ）、横向きは見えている側面の中央（体の上）
    const boltW = this.dots(0.08);
    const boltH = Math.max(2, this.dots(0.2));
    const turned = step !== 0;
    const span = silhouette.rowSpan(Math.round(this.toCell(0, 0, 0).y));
    const bolts: { x: number; y: number }[] = [];
    for (const side of [-1, 1] as const) {
      // 横向きのとき、外向きの面がカメラを向いていない側は体の陰になる
      if (turned && -side * Math.sin(rotY) <= 0) continue;
      if (!turned && span === null) continue;
      const p = this.toCell(side * (turned ? 0.6 : 0.68), 0, 0);
      bolts.push({
        x: boltX({
          side,
          turned,
          projectedX: p.x,
          cols: cells,
          boltW,
          span: span ?? { min: 0, max: cells - 1 },
        }),
        y: Math.round(p.y) - Math.floor(boltH / 2),
      });
    }
    if (!turned) for (const b of bolts) put(b.x, b.y, boltW, boltH, this.colors.dark);

    // 体
    ctx.drawImage(this.glCanvas, 0, 0, cells, cells, 0, bodyOff * s, cells * s, cells * s);
    if (turned) for (const b of bolts) put(b.x, b.y, boltW, boltH, this.colors.dark);

    // アンテナ: 体のてっぺんから棒と光を立てる
    const col = Math.floor(this.toCell(ANTENNA_X, 0.52, 0).x);
    const top = silhouette.topRow(col) ?? cells;
    const stickLen = this.dots(0.2);
    let lamp = this.dots(0.17);
    if (lamp % 2 === 0) lamp += 1;
    const pulse = (Math.sin(t * (sleeping ? 1.0 : 2.2)) + 1) / 2;
    const on = reduced ? 1 : MathUtils.smoothstep(pulse, 0.4, 0.6);
    this.antennaColor.copy(this.antennaOffColor).lerp(this.glowColor, sleeping ? on * 0.6 : on);
    put(col, top - stickLen, 1, stickLen, this.colors.dark);
    put(
      col - (lamp - 1) / 2,
      top - stickLen - lamp,
      lamp,
      lamp,
      `#${this.antennaColor.getHexString()}`
    );

    // 顔の画面の中身
    if (face === 'eyes') {
      const blink = !reduced && !sleeping && t % BLINK_PERIOD_S < BLINK_S;
      const w = this.dots(0.12);
      const h = sleeping || blink ? 1 : Math.max(2, this.dots(0.18));
      const offset = eyeOffset(nx, ny);
      const dy = offset.y - (sleeping ? SLEEP_EYE_DROP : 0);
      for (const ex of EYE_XS) {
        const q = this.toCell(ex + offset.x, EYE_Y + dy, FACE_Z);
        put(Math.round(q.x - w / 2), Math.round(q.y - h / 2), w, h, this.colors.glow);
      }
      return;
    }
    const bitmap =
      face === 'loading'
        ? loadingBitmap(reduced ? 'all' : ((Math.floor(now / LOADING_STEP_MS) % 3) as 0 | 1 | 2))
        : FACE_BITMAPS[face];
    const center = this.toCell(0, SCREEN_Y, FACE_Z);
    const x0 = Math.round(center.x - bitmap[0].length / 2);
    const y0 = Math.round(center.y - bitmap.length / 2);
    bitmap.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const c = row[x];
        if (c === '#') put(x0 + x, y0 + y, 1, 1, this.colors.glow);
        else if (c === 'o') put(x0 + x, y0 + y, 1, 1, this.colors.dim);
      }
    });
  }
}
