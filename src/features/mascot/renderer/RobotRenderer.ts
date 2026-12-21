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
import {
  FACE_BITMAPS,
  type FaceName,
  loadingBitmap,
  MARK_BITMAPS,
  type MarkName,
} from '@/src/features/mascot/libs/faces';
import {
  bodyTurn,
  cellsFor,
  devicePxPerDot,
  eyeOffset,
  type MascotSize,
  normalizePointer,
} from '@/src/features/mascot/libs/grid';
import { paletteFor } from '@/src/features/mascot/libs/palette';
import type { NaviPose, PoseSource } from '@/src/features/mascot/libs/pose';
import {
  type DotLight,
  lieTransform,
  lyingLight,
  shadeDots,
} from '@/src/features/mascot/libs/shade';
import { readSilhouette, type Silhouette, boltX } from '@/src/features/mascot/libs/silhouette';
import { warnOnce } from '@/src/features/mascot/libs/warnOnce';
import type { Theme } from '@/src/features/theme';

/** RobotRenderer に渡す設定 */
export type RobotRendererOptions = {
  size: MascotSize;
  /**
   * 1 ドットのデバイスピクセル数（整数）。省略すると devicePxPerDot(dpr)（約 2 CSS px）。
   * ナビの部屋は、部屋を拡大して描くときに部屋と同じ大きさのドットで描く（setPxPerDot で変える）
   */
  pxPerDot?: number;
  theme: Theme;
  reducedMotion: boolean;
  faces: FaceController;
  /**
   * 描くたびに今の姿を返す（出かける流れ・部屋）。実際のキャンバスの CSS の大きさと動きを減らす設定を渡す。
   * 返す姿の x・y の分だけ入れ物を動かすのは呼び出し側（同じ呼び出しの中で動かす）
   */
  pose: PoseSource;
  /**
   * 描くたびに、表示用キャンバスのドットごとの明かりを返す（ナビの部屋のダークのテーマ）。null・省略なら暗くしない。
   * 掛けるのは体（体・足・耳のボルト・アンテナの棒・背中の通気口）だけで、顔の画面とその中身・アンテナの光・記号は
   * 光るものとしてそのまま描く。渡すと毎フレーム画素を読むので、キャンバスを読み出し向け（willReadFrequently）にする
   */
  light?: () => DotLight | null;
  onFaceChange: (face: FaceName | 'sleep') => void;
};

/** 画面に出す顔。'sleep' は目を閉じた線 */
type ShownFace = FaceName | 'sleep';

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
/** 背中の通気口の幅と高さ（体の座標。背もたれに隠れない上の方に横に 3 本） */
const BACK_VENT_W = 0.4;
const BACK_VENT_YS = [0.26, 0.16, 0.06] as const;
const ANTENNA_X = 0.35;
/** 眠っているときの視線（見本の値） */
const SLEEP_NY = 0.3;
const SLEEP_EYE_DROP = 0.04;
/** 歩くとき、左右の足を交互に上げる間隔 */
const WALK_STEP_S = 0.2;
/** つままれてジタバタするときの、足を交互に上げる間隔（秒） */
const STRUGGLE_STEP_S = 0.08;
/** 覗いているとき、目の位置を変える間隔 */
const LOOK_STEP_S = 1;
/** 覗いているときの視線（見本の値。ny は正が下） */
const LOOK_AROUND = [
  { nx: -1, ny: 0 },
  { nx: -0.2, ny: 0.6 },
  { nx: -1, ny: -0.4 },
] as const;
/** 記号の 1 マスのドット数 */
const MARK_SCALE = 2;
/** 汗の色（ライト・ダーク共通） */
const SWEAT_COLOR = '#7cc4ff';
/** 音符が出る周期と、そのうち出ている時間 */
const NOTE_PERIOD_S = 1.4;
const NOTE_SHOW_S = 0.9;
/** 音符が出ているあいだに上がるドット数 */
const NOTE_RISE = 2;
/** Z が浮かんで消える周期と、消え始める位置（周期に対する割合） */
const ZZZ_PERIOD_S = 2.4;
const ZZZ_HIDE_PHASE = 0.85;
/** Z が 1 周期で右・上へ動くドット数（見本の値）。上へは、寝転んだ体の上の空いている行の中だけ動く */
const ZZZ_DRIFT_X = 3;
const ZZZ_RISE = 6;
/** 寝転んだときの Z の左端（キャンバスの幅に対する割合。見本の値） */
const ZZZ_X_RATE = 0.66;

/** 表示しない理由は 1 種類として 1 回だけ出す（以前の 1 つのフラグと同じ） */
const warnRenderer = (message: string): void => warnOnce('renderer', message);

/**
 * ドット絵のロボットを描くレンダラー。
 * 体だけを WebGL で粗い解像度に描き、表示用の 2D キャンバスに整数倍で写してから、
 * 足・耳のボルト・アンテナ・顔の画面の中身をドットのブロックで描き足す。
 */
export class RobotRenderer {
  private readonly ctx: CanvasRenderingContext2D;
  /** 寝転んだ姿を、回す前に描いておくキャンバス（表示用と同じ大きさ） */
  private readonly lieCanvas: HTMLCanvasElement;
  private readonly lieCtx: CanvasRenderingContext2D;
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
  private readonly getPose: PoseSource;
  private readonly getLight: (() => DotLight | null) | null;
  private onFaceChange: (face: ShownFace) => void;
  private reducedMotion: boolean;
  private colors = { dark: '', glow: '', dim: '', vent: '' };

  private size: MascotSize = 80;
  /** 呼び出し側が決めた 1 ドットのデバイスピクセル数。null なら devicePxPerDot(dpr) */
  private fixedPxPerDot: number | null = null;
  private cells = 0;
  private dpr = 1;
  private pxPerDot = 1;
  private unit = 1;
  private raw = new Uint8Array(0);
  private rgba = new Uint8ClampedArray(0);

  private pointer: { x: number; y: number } | null = null;
  /**
   * 基準の位置（setBase）にいるときのキャンバスの中心（クライアント座標。マスコットではフッターの持ち上げを含む。
   * 姿のずれとジャンプは含まない）。毎フレーム測らないよう、大きさとウィンドウが変わったときに測り直す
   */
  private center = { cx: 0, cy: 0 };
  /** 入れ物の基準の位置（マスコットでは家。CSS px、右・上が正）。姿のずれとフッターの持ち上げを除いたもの */
  private base = { x: 0, y: 0 };
  /** 直近の描画で受け取った姿の、基準の位置からのずれ（CSS px、右・上が正） */
  private poseOffset = { x: 0, y: 0 };
  /** 直近の描画の、立ち姿の足の下端の行（含まない。キャンバスの上から数えたドット）。描く前は 40 ドットで 36 の目安 */
  private footRow: number | null = null;
  /** ジャンプでキャンバス要素を上へ動かしている量（CSS px） */
  private liftCss = 0;
  private jumpAt: number | null = null;
  private lastFace: ShownFace | null = null;
  private lastDrawAt = Number.NEGATIVE_INFINITY;
  private raf: number | null = null;
  private started = false;
  private contextLost = false;
  private disposed = false;

  private constructor(
    private readonly canvas: HTMLCanvasElement,
    ctx: CanvasRenderingContext2D,
    lieCanvas: HTMLCanvasElement,
    lieCtx: CanvasRenderingContext2D,
    glCanvas: HTMLCanvasElement,
    gl: WebGL2RenderingContext,
    renderer: WebGLRenderer,
    options: RobotRendererOptions
  ) {
    this.ctx = ctx;
    this.lieCanvas = lieCanvas;
    this.lieCtx = lieCtx;
    this.glCanvas = glCanvas;
    this.gl = gl;
    this.renderer = renderer;
    this.faces = options.faces;
    this.getPose = options.pose;
    this.getLight = options.light ?? null;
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
    this.fixedPxPerDot = options.pxPerDot ?? null;
    this.applySize(options.size);
  }

  /** レンダラーを作る。WebGL が使えなければ null を返す（console.warn は 1 回だけ） */
  static create(canvas: HTMLCanvasElement, options: RobotRendererOptions): RobotRenderer | null {
    // 明かりを掛けるときは毎フレーム getImageData で読むので、読み出し向けにする（左下のマスコットは今までどおり）
    const settings: CanvasRenderingContext2DSettings = {
      willReadFrequently: options.light !== undefined,
    };
    const ctx = canvas.getContext('2d', settings);
    const lieCanvas = document.createElement('canvas');
    const lieCtx = lieCanvas.getContext('2d', settings);
    if (!ctx || !lieCtx) {
      warnRenderer('2D キャンバスが使えないため表示しません');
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
      warnRenderer('WebGL2 が使えないため表示しません');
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
      return new RobotRenderer(canvas, ctx, lieCanvas, lieCtx, glCanvas, gl, renderer, options);
    } catch (error) {
      warnRenderer(`WebGL の初期化に失敗したため表示しません: ${String(error)}`);
      return null;
    }
  }

  /**
   * 足の下端の線（キャンバスの上から数えたドット。立ち姿の足のすぐ下の行）。寝転んだ姿もこの線に体の下端がそろう。
   * 部屋では、この線を床・椅子の座面・マットレスの上面に合わせて置く。まだ描いていなければ大きさからの目安
   */
  footLine(): number {
    return this.footRow ?? Math.round(this.cells * 0.9);
  }

  /**
   * 表示用キャンバスの CSS の大きさ（px）。1 ドットを整数のデバイスピクセルにするため、
   * 小数の dpr では名目の大きさ（80 / 60）と違う（dpr 1.25 では 96 / 72）。家を画面に収める計算に使う
   */
  cssSize(): number {
    const css = (this.cells * this.pxPerDot) / this.dpr;
    // 大きさを決める前などで有限の正の数にならなければ、名目の大きさにする
    return Number.isFinite(css) && css > 0 ? css : this.size;
  }

  /** 表示用キャンバスの大きさと、体を描く粗い描画バッファを作り直す */
  setSize(size: MascotSize): void {
    if (this.disposed) return;
    this.applySize(size);
    this.redraw();
  }

  /** 1 ドットのデバイスピクセル数を変える（ナビの部屋の拡大）。null なら devicePxPerDot(dpr) に戻す */
  setPxPerDot(pxPerDot: number | null): void {
    if (this.disposed || pxPerDot === this.fixedPxPerDot) return;
    this.fixedPxPerDot = pxPerDot;
    this.applySize(this.size);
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
    // 寝転んだ姿の描画バッファを手放す
    this.lieCanvas.width = 0;
    this.lieCanvas.height = 0;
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

  /** 今のキャンバスの中心（クライアント座標）。姿のずれ（出かけている分など）を含み、ジャンプは含まない */
  centerOnScreen(): { cx: number; cy: number } {
    return { cx: this.center.cx + this.poseOffset.x, cy: this.center.cy - this.poseOffset.y };
  }

  /**
   * 入れ物の基準の位置（マスコットでは家、部屋ではナビの立つ位置）を伝える。入れ物の transform を書くのと同じ呼び出しで呼ぶ。
   * 測ってある中心は前の位置の入れ物から測ったものなので、動いた分だけずらす
   * （測り直さなくても、入れ物を動かした直後から centerOnScreen が合う）
   */
  setBase(x: number, y: number): void {
    this.center = {
      cx: this.center.cx + (x - this.base.x),
      cy: this.center.cy - (y - this.base.y),
    };
    this.base = { x, y };
  }

  /** キャンバスの位置を測り直す（マスコットの置き場所を外から動かしたときに呼ぶ） */
  remeasure(): void {
    if (this.disposed) return;
    this.measureCenter();
  }

  private measureCenter(): void {
    // getBoundingClientRect は transform を含むので、ジャンプ中に測ってもジャンプしていない位置にする。
    // 入れ物は直近の姿の分だけ動かされている（呼び出し側が translate を書く）ので、その分も引いて基準の位置にする
    const rect = this.canvas.getBoundingClientRect();
    this.center = {
      cx: rect.left + rect.width / 2 - this.poseOffset.x,
      cy: rect.top + rect.height / 2 + this.liftCss + this.poseOffset.y,
    };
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
      vent: `#${new Color(palette.body).lerp(new Color(palette.dark), 0.5).getHexString()}`,
    };
  }

  private applySize(size: MascotSize): void {
    const cells = cellsFor(size);
    this.size = size;
    this.cells = cells;
    const dpr = window.devicePixelRatio || 1;
    this.dpr = dpr;
    this.pxPerDot = this.fixedPxPerDot ?? devicePxPerDot(dpr);
    this.unit = VIEW_HEIGHT / cells;

    // 1 ドットを整数のデバイスピクセルにするため、CSS の大きさは描画バッファ ÷ dpr にする
    // （dpr 1・1.5・2 ではちょうど size px。dpr 1.25 では 80→96px・60→72px、1.75 では 80→約 91px と大きさは変わるが、ドットの大きさはそろう）
    const cssPx = `${(cells * this.pxPerDot) / dpr}px`;
    this.canvas.width = cells * this.pxPerDot;
    this.canvas.height = cells * this.pxPerDot;
    this.canvas.style.width = cssPx;
    this.canvas.style.height = cssPx;
    this.lieCanvas.width = cells * this.pxPerDot;
    this.lieCanvas.height = cells * this.pxPerDot;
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

  /** 視線（−1〜1）。眠り・覗く・決まった向き・ポインターの順に決める */
  private gaze(t: number, pose: NaviPose, sleeping: boolean): { nx: number; ny: number } {
    if (sleeping) return { nx: 0, ny: SLEEP_NY };
    if (this.reducedMotion) return { nx: 0, ny: 0 };
    if (pose.lookAround) return LOOK_AROUND[Math.floor(t / LOOK_STEP_S) % LOOK_AROUND.length];
    if (pose.facing === 'back') return { nx: 0, ny: 0 };
    if (pose.facing !== null) return { nx: pose.facing / 2, ny: 0 };
    if (!this.pointer) return { nx: 0, ny: 0 };
    return normalizePointer(this.pointer.x, this.pointer.y, this.centerOnScreen(), {
      w: window.innerWidth,
      h: window.innerHeight,
    });
  }

  private draw(now: number): void {
    const { ctx, cells, pxPerDot: s, reducedMotion: reduced } = this;
    const t = now / 1000;

    // 名目の大きさではなく実際のキャンバスの大きさ（小数の dpr でも外へ出きり、覗く量も 5/8 にそろう）
    const pose = this.getPose(now, { size: this.cssSize(), reduced });
    this.poseOffset = { x: pose.x, y: pose.y };

    // FaceController の表情があるときはそちらを優先する（表情のきっかけで操作が記録され、起きるため）
    const controlled = this.faces.current(now);
    const shown: ShownFace =
      controlled !== 'eyes' ? controlled : pose.asleep ? 'sleep' : (pose.face ?? 'eyes');
    if (shown !== this.lastFace) {
      this.lastFace = shown;
      this.onFaceChange(shown);
    }
    const sleeping = shown === 'sleep';
    const lying = pose.lying;
    const walking = pose.walking && !reduced;

    const { nx, ny } = this.gaze(t, pose, sleeping);

    const jt = this.jumpAt === null ? -1 : (now - this.jumpAt) / JUMP_MS;
    const jumpSin = !reduced && jt >= 0 && jt <= 1 ? Math.sin(jt * Math.PI) : 0;
    const bob = !reduced && Math.sin(t * (sleeping ? 1.2 : 2.4)) > 0 ? 1 : 0;
    // ジャンプはキャンバス要素ごと動かす（applyLift）。キャンバスの中では、屈伸で体だけを 1 ドット沈める（足は動かさない）
    this.applyLift(Math.round((jumpSin * JUMP_HEIGHT) / this.unit));
    // 歩くときは屈伸の代わりに、足を交互に 1 ドット上げ、体と足を 1 ドット上げる（見本と同じ）。
    // 寝転ぶときは、倒した絵で体と足がずれないよう屈伸しない
    let bodyOff = jumpSin > 0 || lying ? 0 : bob;
    let feetOff: readonly [number, number] = [0, 0];
    if (walking) {
      const leftUp = Math.floor(t / (pose.struggling ? STRUGGLE_STEP_S : WALK_STEP_S)) % 2 === 1;
      bodyOff = -1;
      feetOff = leftUp ? [-2, -1] : [-1, -2];
    }

    const { step, rotY, back } = bodyTurn(pose, nx, sleeping || reduced);
    this.robot.rotation.y = rotY;
    this.robot.updateMatrixWorld(true);

    const silhouette = this.renderBody();

    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.imageSmoothingEnabled = false;
    // 寝転ぶときは、立った姿を別のキャンバスに描いてから回して写す
    const target = lying ? this.lieCtx : ctx;
    if (lying) {
      target.clearRect(0, 0, this.lieCanvas.width, this.lieCanvas.height);
      target.imageSmoothingEnabled = false;
    }
    const put = (x: number, y: number, w: number, h: number, color: string, off = bodyOff) => {
      target.fillStyle = color;
      target.fillRect(x * s, (y + off) * s, w * s, h * s);
    };

    // 足（体の後ろ）: 体の下端のすぐ下から。屈伸では沈んだ体に隠れる
    const footW = Math.max(2, this.dots(0.3));
    const footH = Math.max(2, this.dots(0.16));
    /** 立ち姿の足の下端の行と、絵の左端・右端（含まない）の列（寝転ぶときに地面へそろえ、Z の置き場所を決めるため） */
    let footBottom = 0;
    let leftCol = cells;
    let rightCol = 0;
    FOOT_XS.forEach((fx, i) => {
      const p = this.toCell(fx, -0.62, 0.05);
      const mid = Math.floor(p.x);
      let bottom = cells - 1;
      while (bottom > 0 && !silhouette.filled(mid, bottom)) bottom--;
      const x = Math.round(p.x - footW / 2);
      put(x, bottom + 1, footW, footH, this.colors.dark, feetOff[i]);
      footBottom = Math.max(footBottom, bottom + footH);
      leftCol = Math.min(leftCol, x);
      rightCol = Math.max(rightCol, x + footW);
    });
    this.footRow = footBottom + 1;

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
    for (const b of bolts) {
      leftCol = Math.min(leftCol, b.x);
      rightCol = Math.max(rightCol, b.x + boltW);
    }

    // 体
    target.drawImage(this.glCanvas, 0, 0, cells, cells, 0, bodyOff * s, cells * s, cells * s);
    if (turned) for (const b of bolts) put(b.x, b.y, boltW, boltH, this.colors.dark);

    // アンテナ: 体のてっぺんから棒と光を立てる（光は明かりを掛けたあとに描く）
    const col = Math.floor(this.toCell(ANTENNA_X, 0.52, 0).x);
    const top = silhouette.topRow(col) ?? cells;
    const stickLen = this.dots(0.2);
    let lamp = this.dots(0.17);
    if (lamp % 2 === 0) lamp += 1;
    put(col, top - stickLen, 1, stickLen, this.colors.dark);
    rightCol = Math.max(rightCol, col - (lamp - 1) / 2 + lamp);

    // 背中を見せるときは、顔の画面が体の向こう側に隠れるので、背中の通気口を描く（体と一緒に屈伸する）
    if (back) {
      const w = this.dots(BACK_VENT_W);
      for (const vy of BACK_VENT_YS) {
        const q = this.toCell(0, vy, -FACE_Z);
        put(Math.round(q.x - w / 2), Math.round(q.y), w, 1, this.colors.vent);
      }
    }

    // 寝転ぶときに、回した絵の下端（立ち姿の左端の列）を立ち姿の足の下端の行にそろえるため、下げるドット数
    const shift = footBottom + 1 + leftCol - cells;

    // 部屋の明かりを、ここまでに描いた体にだけ掛ける。顔の画面は光るので、掛けたあとに画面だけを描き直す
    const light = this.getLight?.() ?? null;
    if (light) {
      this.shade(target, lying ? lyingLight(light, cells, shift) : light);
      if (!back) this.drawScreen(target, bodyOff);
    }

    const pulse = (Math.sin(t * (sleeping ? 1.0 : 2.2)) + 1) / 2;
    const on = reduced ? 1 : MathUtils.smoothstep(pulse, 0.4, 0.6);
    this.antennaColor.copy(this.antennaOffColor).lerp(this.glowColor, sleeping ? on * 0.6 : on);
    put(
      col - (lamp - 1) / 2,
      top - stickLen - lamp,
      lamp,
      lamp,
      `#${this.antennaColor.getHexString()}`
    );

    // 顔の画面の中身（背中を見せるときは、画面が体の向こう側にあるので描かない）
    if (!back) {
      if (shown === 'eyes' || shown === 'sleep') {
        const blink = !reduced && !sleeping && t % BLINK_PERIOD_S < BLINK_S;
        const w = this.dots(0.12);
        const h = sleeping || blink ? 1 : Math.max(2, this.dots(0.18));
        const offset = eyeOffset(nx, ny);
        const dy = offset.y - (sleeping ? SLEEP_EYE_DROP : 0);
        for (const ex of EYE_XS) {
          const q = this.toCell(ex + offset.x, EYE_Y + dy, FACE_Z);
          put(Math.round(q.x - w / 2), Math.round(q.y - h / 2), w, h, this.colors.glow);
        }
      } else {
        const bitmap =
          shown === 'loading'
            ? loadingBitmap(
                reduced ? 'all' : ((Math.floor(now / LOADING_STEP_MS) % 3) as 0 | 1 | 2)
              )
            : FACE_BITMAPS[shown];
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

    if (lying) {
      // 中心で −90 度回し（頭が左）、回した絵の下端が立ち姿の足の下端の行にそろうよう shift ドット下げて写す
      ctx.setTransform(...lieTransform(cells, shift, s));
      ctx.drawImage(this.lieCanvas, 0, 0);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      // 寝転んでいても、ほかの表情（テーマ切替のびっくりなど）を見せているあいだは Z を出さない
      if (sleeping) {
        // 立ち姿の右端の列が、回した絵の一番上の行になる
        for (let y = 0; y < cells; y++) {
          const rowSpan = silhouette.rowSpan(y);
          if (rowSpan) rightCol = Math.max(rightCol, rowSpan.max + 1);
        }
        this.drawZzz(t, cells + shift - rightCol);
      }
    } else if (pose.mark) {
      // 記号は向いている側の上に出す（右の端から内側を向いて覗くとき、右上だと画面の外になるため）
      this.drawMark(pose.mark, t, bodyOff, step < 0);
    }
  }

  /** target に描いたもの（体）に、ドットごとの明かりを掛ける */
  private shade(target: CanvasRenderingContext2D, light: DotLight): void {
    const { width, height } = target.canvas;
    const image = target.getImageData(0, 0, width, height);
    shadeDots(image.data, width, height, this.pxPerDot, light);
    target.putImageData(image, 0, 0);
  }

  /**
   * 顔の画面だけを描き直す。体は色を書かずに奥行きだけを書いて描き、体に隠れる部分は描かない
   * （体を描いたときと同じ形になる。描いた直後の同じタスクの中なら、WebGL のキャンバスから写せる）
   */
  private drawScreen(target: CanvasRenderingContext2D, bodyOff: number): void {
    const { cells, pxPerDot: s } = this;
    this.bodyMaterial.colorWrite = false;
    this.renderer.render(this.scene, this.camera);
    this.bodyMaterial.colorWrite = true;
    target.drawImage(this.glCanvas, 0, 0, cells, cells, 0, bodyOff * s, cells * s, cells * s);
  }

  /**
   * 記号のビットマップを 1 マス scale ドットで、表示用キャンバスの (x, y) ドットから描く。
   * 上へ動いてもキャンバスの上端で切れないよう、y は 0 より上へ出さない
   */
  private putMark(
    bitmap: readonly string[],
    x: number,
    y: number,
    color: string,
    scale = MARK_SCALE
  ): void {
    const { ctx, pxPerDot: s } = this;
    const top = Math.max(0, y);
    const k = scale * s;
    ctx.fillStyle = color;
    bitmap.forEach((row, r) => {
      for (let q = 0; q < row.length; q++) {
        if (row[q] === '#') ctx.fillRect(x * s + q * k, top * s + r * k, k, k);
      }
    });
  }

  /** 記号の位置（ドット）。頭の右上（キャンバスの右上）、left なら左上 */
  private markOrigin(bitmap: readonly string[], left: boolean): { x: number; y: number } {
    return {
      x: left ? 2 : this.cells - bitmap[0].length * MARK_SCALE - 2,
      y: Math.max(1, Math.round(this.cells * 0.08)),
    };
  }

  /**
   * 記号を頭の右上（left なら左上）に描く。
   * 体と一緒に屈伸・歩きで上下し、音符はときどき出て、出ているあいだ上がる
   */
  private drawMark(name: MarkName, t: number, bodyOff: number, left: boolean): void {
    let rise = 0;
    if (name === 'note' && !this.reducedMotion) {
      const phase = t % NOTE_PERIOD_S;
      if (phase > NOTE_SHOW_S) return;
      rise = Math.round((phase / NOTE_SHOW_S) * NOTE_RISE);
    }
    const bitmap = MARK_BITMAPS[name];
    const origin = this.markOrigin(bitmap, left);
    const color = name === 'sweat' ? SWEAT_COLOR : this.colors.glow;
    this.putMark(bitmap, origin.x, origin.y + bodyOff - rise, color);
  }

  /**
   * 寝転んで眠っているあいだ、Z を右上へ浮かべて消す（見本の zzz と同じ動き）。
   * 寝転んだ体の上の空いている行（0〜bodyTop − 1）は 30 ドットで 5 行ほどしか無く、2 倍の Z（10 行）は体に重なるため、
   * 見本と同じく 1 マス = 1 ドットで描き、体に重ならず上端で切れない範囲でだけ上へ動かす
   *
   * @param bodyTop 寝転んだ絵の一番上の行（ドット）
   */
  private drawZzz(t: number, bodyTop: number): void {
    const phase = (t % ZZZ_PERIOD_S) / ZZZ_PERIOD_S;
    if (phase > ZZZ_HIDE_PHASE) return;
    const bitmap = MARK_BITMAPS.z;
    const start = Math.max(0, bodyTop - bitmap.length);
    const rise = Math.min(ZZZ_RISE, start);
    const x = Math.min(
      Math.round(this.cells * ZZZ_X_RATE) + Math.round(phase * ZZZ_DRIFT_X),
      this.cells - bitmap[0].length
    );
    this.putMark(bitmap, x, start - Math.round(phase * rise), this.colors.glow, 1);
  }
}
