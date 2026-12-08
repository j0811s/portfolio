import type { MarkName } from './faces';
import { DOT_CSS_PX, type MascotSize } from './grid';

/** 最後の操作からこの時間（ミリ秒）が経つと、マスコットは家から出かける */
export const OUT_MS = 10_000;
/** 最後の操作からこの時間（ミリ秒）が経つと、家か右下の休憩の場所で眠る */
export const SLEEP_MS = 25_000;
/** キャンバスの中心からポインターまでの距離がこれ未満なら、覗いているところを見つかったとみなす（CSS px） */
export const CAUGHT_PX = 180;
/** 404 ページで、家で ? を出して見回す長さ（ms） */
export const LOST_MS = 4000;

/** 歩く・出入りの速さ（CSS px／秒） */
const SPEED = 60;
/** びっくりして引っ込むときの速さの倍率 */
const CAUGHT_SPEED_RATE = 3;
/** 覗く高さ（家から上へのずれ。CSS px） */
const PEEK_Y = 80;
/**
 * 覗くとき、キャンバスの幅のうち画面の内側に出す割合（1 ドットに丸める。80px なら 50px、60px なら 38px）。
 * 内側を向いたときのびっくり・ウインクの絵の右端は、ブラウザでの実測でキャンバスの左から 80px で 40px、60px で 32px。
 * 半分（60px で 30px）ではその絵が切れるため、両目と絵がすべて見える量にしている
 */
const PEEK_REVEAL_RATE = 5 / 8;
/** 画面の端とキャンバスのあいだの余白（家の left / bottom と同じ） */
const EDGE = 20;
/** 休憩の場所で、キャンバスの右端が画面の右から離れる距離（20 + PageTop 48 + 24） */
const REST_GAP = 92;
/** 覗いている時間 */
const PEEK_MS = 3500;
/** びっくりして止まっている時間 */
const CAUGHT_PAUSE_MS = 500;
/** ウインクを見せている時間 */
const WINK_MS = 900;
/** 寝ぼけて ? を出すまでの時間 */
const QUESTION_MS = 600;
/** 寝ぼけてから帰り始めるまでの時間 */
const WAKE_MS = 1700;
/** 1 回の update で進める時間の上限。タブが隠れていたあとに瞬間移動させない */
const MAX_DT_MS = 250;

export type TripState =
  | 'lost'
  | 'home'
  | 'walkOut'
  | 'exit'
  | 'peekIn'
  | 'peeking'
  | 'caught'
  | 'wink'
  | 'peekOut'
  | 'toRest'
  | 'rest'
  | 'wake'
  | 'walkHome';

export type TripEnv = {
  viewportW: number;
  size: MascotSize;
  reduced: boolean;
};

export type TripPose = {
  state: TripState;
  /** 家（left: 20px; bottom: 20px）からのずれ。CSS px、右・上が正。2 の倍数 */
  x: number;
  y: number;
  /** 体の向きの段階。null ならポインターの方を向く（家と右下の休憩だけ） */
  facing: -2 | 0 | 2 | null;
  walking: boolean;
  /** 眠っている（家か右下で、最後の操作から SLEEP_MS 以上） */
  asleep: boolean;
  /** 寝転ぶ（asleep かつ reduced でない） */
  lying: boolean;
  /** 覗いているあいだ、目をきょろきょろさせる */
  lookAround: boolean;
  face: 'smile' | 'surprise' | 'wink' | 'sleepy' | 'shy' | null;
  mark: MarkName | null;
};

/** 状態ごとの見た目（asleep のときは update が face・mark を null にする） */
type Look = Pick<TripPose, 'facing' | 'walking' | 'face' | 'mark'>;

const LOOKS: Record<Exclude<TripState, 'wake'>, Look> = {
  lost: { facing: null, walking: false, face: null, mark: 'question' },
  home: { facing: null, walking: false, face: null, mark: null },
  walkOut: { facing: 2, walking: true, face: 'smile', mark: 'note' },
  exit: { facing: 2, walking: true, face: 'smile', mark: 'note' },
  peekIn: { facing: -2, walking: false, face: null, mark: null },
  peeking: { facing: -2, walking: false, face: null, mark: null },
  caught: { facing: -2, walking: false, face: 'surprise', mark: 'bang' },
  wink: { facing: -2, walking: false, face: 'wink', mark: null },
  peekOut: { facing: -2, walking: false, face: null, mark: null },
  toRest: { facing: -2, walking: true, face: 'smile', mark: 'note' },
  rest: { facing: null, walking: false, face: null, mark: null },
  walkHome: { facing: -2, walking: true, face: 'shy', mark: 'sweat' },
};

/** 1 ドット（2 の倍数）に丸める。max を超えないよう、max 以下の最大の 2 の倍数までに収める */
function snapToDot(value: number, max: number): number {
  const snapped = Math.round(value / DOT_CSS_PX) * DOT_CSS_PX;
  return Math.min(snapped, Math.floor(max / DOT_CSS_PX) * DOT_CSS_PX);
}

/**
 * 出かける流れの状態機械。
 *
 * 家（左下）で待ち、最後の操作から OUT_MS 経つと右へ歩いて画面の外へ出て、右の端から覗き、
 * 右下で休んで眠る。操作があると、その時の様子に応じて驚く・ウインクする・家へ帰る。
 * DOM・時計・乱数を持たない純粋な計算で、時刻と環境は呼び出し側から渡す。
 */
export class TripController {
  private state: TripState = 'home';
  private enteredAt: number;
  private lastActive: number;
  private lastUpdate: number;
  /** 丸める前の x。遅いフレームでも少しずつ進めるために持つ */
  private x = 0;
  private y = 0;
  /** wake の前にいた場所（home なら家に戻り、rest なら家へ歩いて帰る） */
  private wakeFrom: 'home' | 'rest' = 'home';
  /** ウインクのあとの引っ込みか（着いたら休憩ではなく家へ帰る） */
  private fromWink = false;
  /** 直近の update の環境。activity が右の外の位置を知るために持つ */
  private env: TripEnv | null = null;

  /** lost: 404 ページ用。家で ? を出して LOST_MS 見回してから、いつもどおり家で待つ */
  constructor(now: number, options: { lost?: boolean } = {}) {
    if (options.lost) this.state = 'lost';
    this.enteredAt = now;
    this.lastActive = now;
    this.lastUpdate = now;
  }

  /** 操作があった。pointerDistance はキャンバスの中心から最後のポインターまで（CSS px）。ポインターが一度も無ければ null */
  activity(now: number, pointerDistance: number | null): void {
    const asleep = this.isAsleep(now);
    this.lastActive = now;

    switch (this.state) {
      case 'home':
      case 'rest':
        if (asleep) {
          this.wakeFrom = this.state;
          this.enter('wake', now);
        } else if (this.state === 'rest') {
          this.enter('walkHome', now);
        }
        break;
      case 'walkOut':
      case 'toRest':
        this.enter('walkHome', now);
        break;
      case 'peekIn':
      case 'peeking':
        if (pointerDistance !== null && pointerDistance < CAUGHT_PX) {
          this.enter('caught', now);
        } else {
          this.fromWink = true;
          this.enter('wink', now);
        }
        break;
      case 'exit':
      case 'peekOut':
        this.x = this.outsideX();
        this.y = 0;
        this.enter('walkHome', now);
        break;
      default:
        // lost・caught・wink・wake・walkHome は今の反応を続ける
        break;
    }
  }

  /** 時間を進めて今の姿を返す（毎フレーム呼ぶ） */
  update(now: number, env: TripEnv): TripPose {
    this.env = env;
    const dt = Math.min(Math.max(now - this.lastUpdate, 0), MAX_DT_MS) / 1000;
    this.lastUpdate = now;

    const resting =
      this.state === 'home' ||
      this.state === 'lost' ||
      (this.state === 'wake' && this.wakeFrom === 'home');
    if (env.reduced && !resting) {
      this.x = 0;
      this.y = 0;
      this.enter('home', now);
    }

    this.advance(now, dt, env);

    const out = this.outsideX();
    this.x = Math.min(Math.max(this.x, 0), out);

    return this.pose(now, env);
  }

  private enter(state: TripState, now: number): void {
    this.state = state;
    this.enteredAt = now;
  }

  private outsideX(): number {
    return Math.max((this.env?.viewportW ?? EDGE) - EDGE, 0);
  }

  private isAsleep(now: number): boolean {
    if (this.state === 'rest') return now - this.lastActive >= SLEEP_MS;
    // 家では、歩いて帰ってきたなら着いた時刻から数える（着いた瞬間に寝転ばない）
    if (this.state === 'home') return now - Math.max(this.lastActive, this.enteredAt) >= SLEEP_MS;
    return false;
  }

  private advance(now: number, dt: number, env: TripEnv): void {
    const out = this.outsideX();
    const reveal = Math.round((env.size * PEEK_REVEAL_RATE) / DOT_CSS_PX) * DOT_CSS_PX;
    const peekX = Math.max(env.viewportW - reveal - EDGE, 0);
    const restX = Math.max(env.viewportW - REST_GAP - env.size - EDGE, 0);
    const step = SPEED * dt;
    const elapsed = now - this.enteredAt;

    switch (this.state) {
      case 'lost':
        this.x = 0;
        this.y = 0;
        // 家に戻った時刻（enteredAt）から OUT_MS を数えるため、迷子のあいだは出かけるまでの時間に入れない
        if (elapsed >= LOST_MS) this.enter('home', now);
        break;
      case 'home':
        this.x = 0;
        this.y = 0;
        // 歩いて帰ってきたときは、最後の操作が何十秒も前でも、着いてから OUT_MS は出かけない（enteredAt が着いた時刻）
        if (
          !env.reduced &&
          !this.isAsleep(now) &&
          now - Math.max(this.lastActive, this.enteredAt) >= OUT_MS
        ) {
          this.enter('walkOut', now);
        }
        break;
      case 'walkOut':
        this.x += step;
        if (this.x >= out) {
          this.x = out;
          this.y = PEEK_Y;
          this.enter('exit', now);
        }
        break;
      case 'exit':
        this.enter('peekIn', now);
        break;
      case 'peekIn':
        this.x -= step;
        if (this.x <= peekX) {
          // 行き過ぎた分を戻し、最初の peeking のフレームから覗く位置ちょうどにする
          this.x = peekX;
          this.enter('peeking', now);
        }
        break;
      case 'peeking':
        this.x = peekX;
        if (elapsed >= PEEK_MS) {
          this.fromWink = false;
          this.enter('peekOut', now);
        }
        break;
      case 'caught':
        if (elapsed >= CAUGHT_PAUSE_MS) {
          this.x += step * CAUGHT_SPEED_RATE;
          if (this.x >= out) {
            this.x = out;
            this.y = 0;
            this.enter('walkHome', now);
          }
        }
        break;
      case 'wink':
        if (elapsed >= WINK_MS) {
          this.enter('peekOut', now);
        }
        break;
      case 'peekOut':
        this.x += step;
        if (this.x >= out) {
          this.x = out;
          this.y = 0;
          this.enter(this.fromWink ? 'walkHome' : 'toRest', now);
        }
        break;
      case 'toRest':
        this.x -= step;
        if (this.x <= restX) {
          this.x = restX;
          this.enter('rest', now);
        }
        break;
      case 'rest':
        this.x = restX;
        break;
      case 'wake':
        if (elapsed >= WAKE_MS) {
          this.enter(this.wakeFrom === 'home' ? 'home' : 'walkHome', now);
        }
        break;
      case 'walkHome':
        this.x -= step;
        if (this.x <= 0) {
          this.x = 0;
          this.y = 0;
          this.enter('home', now);
        }
        break;
    }
  }

  private pose(now: number, env: TripEnv): TripPose {
    const asleep = this.isAsleep(now);
    let look: Look;
    if (this.state === 'wake') {
      look = {
        facing: 0,
        walking: false,
        face: 'sleepy',
        mark: now - this.enteredAt >= QUESTION_MS ? 'question' : null,
      };
    } else {
      look = LOOKS[this.state];
    }
    if (asleep) {
      look = { ...look, face: null, mark: null };
    }
    return {
      state: this.state,
      x: snapToDot(this.x, this.outsideX()),
      y: this.y,
      ...look,
      asleep,
      lying: asleep && !env.reduced,
      lookAround: this.state === 'peeking' || (this.state === 'lost' && !env.reduced),
    };
  }
}
