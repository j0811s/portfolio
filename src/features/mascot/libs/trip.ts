import type { MarkName } from './faces';
import { DOT_CSS_PX } from './grid';

/** 最後の操作からこの時間（ミリ秒）が経つと、マスコットは家から出かける */
export const OUT_MS = 10_000;
/** 最後の操作からこの時間（ミリ秒）が経つと、家で眠る */
export const SLEEP_MS = 25_000;
/** 自分で帰ってきたあと、眠るまでの最短（ミリ秒）。着いた瞬間には寝転ばない */
export const SETTLE_MS = 5_000;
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
/** 投げられて止まったあと、目を回している時間 */
export const DIZZY_MS = 1500;
/**
 * 最後のスクロールからこの時間（ms）は、家でその場で足踏みする（歩く姿）。
 * スクロールには終わりのイベントが無いため時間で決める。歩く足の入れ替え（0.2 秒）が 1 回は見える長さ
 */
export const SCROLL_WALK_MS = 300;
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
  | 'wake'
  | 'walkHome'
  /** つままれている。ずれは 0 で、位置は呼び出し側（ドラッグ）が持つ */
  | 'held'
  /** 投げられて滑っている。ずれは 0 で、位置は呼び出し側（ドラッグ）が持つ */
  | 'thrown'
  /** 投げられて止まり、目を回している。ずれは 0（DIZZY_MS のあと home） */
  | 'dizzy'
  /** 話しかけられて、チャット欄が開いている。家にいて（ずれは 0）、出かけず眠らない（endTalk で home） */
  | 'talk';

export type TripEnv = {
  viewportW: number;
  viewportH: number;
  /**
   * キャンバスの実際の CSS の大きさ（RobotRenderer.cssSize()）。小数の dpr では名目の 80 / 60 と違う（dpr 1.25 では 96 / 72）。
   * 名目の大きさで計算すると、画面の外へ出たときに体の端が残り、覗くときに 5/8 より多く見えるため
   */
  size: number;
  reduced: boolean;
  /** 家（キャンバスの左下）の位置。画面の左・下からの距離（CSS px） */
  home: { x: number; y: number };
};

export type TripPose = {
  state: TripState;
  /** 家からのずれ。CSS px、右・上が正（左へ出かけると x は負）。x・y とも 2 の倍数（1 ドット） */
  x: number;
  y: number;
  /** 体の向きの段階。null ならポインターの方を向く（家だけ） */
  facing: -2 | 0 | 2 | null;
  walking: boolean;
  /** 眠っている（家で、最後の操作から SLEEP_MS 以上） */
  asleep: boolean;
  /** 寝転ぶ（asleep かつ reduced でない） */
  lying: boolean;
  /** 覗いているあいだ、目をきょろきょろさせる */
  lookAround: boolean;
  face: 'smile' | 'surprise' | 'wink' | 'sleepy' | 'shy' | 'dizzy' | null;
  mark: MarkName | null;
};

/** 状態ごとの見た目（asleep のときは update が face・mark を null にする） */
type Look = Pick<TripPose, 'facing' | 'walking' | 'face' | 'mark'>;

/** facing は右へ出かけるときの値。左へ出かけるときは向きを反転して返す */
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
  walkHome: { facing: -2, walking: true, face: 'shy', mark: 'sweat' },
  held: { facing: 0, walking: true, face: 'surprise', mark: null },
  thrown: { facing: 0, walking: false, face: 'surprise', mark: null },
  dizzy: { facing: 0, walking: false, face: 'dizzy', mark: null },
  talk: { facing: null, walking: false, face: null, mark: null },
};

/** 1 ドット（2 の倍数）に丸める。max を超えないよう、max 以下の最大の 2 の倍数までに収める（value・max は 0 以上） */
function snapToDot(value: number, max: number): number {
  const snapped = Math.round(value / DOT_CSS_PX) * DOT_CSS_PX;
  return Math.min(snapped, Math.floor(max / DOT_CSS_PX) * DOT_CSS_PX);
}

/**
 * 出かける流れの状態機械。
 *
 * 家で待ち、最後の操作から OUT_MS 経つと、近いほうの端（キャンバスの中心が画面の中心より左なら左、そうでなければ右）へ歩いて画面の外へ出て、
 * その端から覗き、家へ歩いて帰って眠る。操作があると、その時の様子に応じて驚く・ウインクする・家へ帰る。
 * DOM・時計・乱数を持たない純粋な計算で、時刻と環境は呼び出し側から渡す。
 */
export class TripController {
  private state: TripState = 'home';
  private enteredAt: number;
  private lastActive: number;
  private lastUpdate: number;
  /** 丸める前の、家から出た側へ進んだ距離（0 以上）。遅いフレームでも少しずつ進めるために持つ */
  private x = 0;
  private y = 0;
  /** 出かける向き（1 が右、-1 が左）。walkOut に入るときに決め、流れの間は変えない */
  private dir: 1 | -1 = 1;
  /** 覗き終わって引っ込んでいる流れか（操作があると false に戻る） */
  private leaving = false;
  /** 覗き終わった流れで自分から帰ってきた（次の操作まで出かけない） */
  private selfReturned = false;
  /** 話しかけられたが、まだ家に着いていない。次に家に入るとき、home の代わりに talk に入る */
  private talkPending = false;
  /** 最後にスクロールした時刻。家で起きているあいだ、ここから SCROLL_WALK_MS は足踏みする */
  private scrolledAt = Number.NEGATIVE_INFINITY;
  /** 直近の update の環境。activity が外の位置を知るために持つ */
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
    this.leaving = false;
    this.selfReturned = false;

    switch (this.state) {
      case 'home':
        if (asleep) this.enter('wake', now);
        break;
      case 'walkOut':
        this.enter('walkHome', now);
        break;
      case 'peekIn':
      case 'peeking':
        if (pointerDistance !== null && pointerDistance < CAUGHT_PX) {
          this.enter('caught', now);
        } else {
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
        // lost・caught・wink・wake・walkHome・held・thrown・dizzy・talk は今の状態を続ける
        break;
    }
  }

  /**
   * スクロールした。家にいるときだけ記録し、起きていれば SCROLL_WALK_MS のあいだ足踏みする（操作として数えるのは activity）。
   * つままれている・滑っている間のスクロールは記録しない（置いた直後に足踏みしないように）
   */
  scroll(now: number): void {
    if (this.state === 'home') this.scrolledAt = now;
  }

  /** 家にいる（起きていても、眠っていても、寝ぼけていても）。体のタップで話しかけられるかの判定に使う */
  isHome(): boolean {
    return this.state === 'home' || this.state === 'wake';
  }

  /**
   * 話しかけられた（チャット欄が開いた）。家にいれば（眠っていても）すぐ talk に入る。
   * 出かけているときは、操作があったときと同じく家へ帰り始め（覗いていればウインクしてから）、家に着いたら talk に入る。
   * つままれている・滑っている間は何もせず false を返す（チャット欄を開かない。ドラッグが始まると呼び出し側が閉じる）
   */
  talk(now: number): boolean {
    if (this.state === 'held' || this.state === 'thrown') return false;
    if (this.state === 'talk') return true;
    this.activity(now, null);
    this.talkPending = true;
    if (this.isHome()) this.enter('home', now);
    return true;
  }

  /**
   * 話し終えた（チャット欄が閉じた）。talk なら place と同じく家に入り、OUT_MS・SLEEP_MS を数え直す。
   * まだ帰る途中なら、家に着いても talk に入らない。それ以外の状態（ドラッグで閉じたときの held など）は変えない
   */
  endTalk(now: number): void {
    this.talkPending = false;
    if (this.state === 'talk') this.place(now);
  }

  /** つままれた。どの状態からでも held に入り、ずれを 0 にする（つまんでいる間の位置は呼び出し側が持つ） */
  hold(now: number): void {
    this.x = 0;
    this.y = 0;
    this.leaving = false;
    this.selfReturned = false;
    this.talkPending = false;
    this.enter('held', now);
  }

  /** 投げられた。どの状態からでも thrown に入り、ずれを 0 にする（滑っている間の位置は呼び出し側が持つ） */
  throw(now: number): void {
    this.x = 0;
    this.y = 0;
    this.leaving = false;
    this.selfReturned = false;
    this.talkPending = false;
    this.enter('thrown', now);
  }

  /**
   * 置かれた。家に入り、now から OUT_MS・SLEEP_MS を数える（新しい家の位置は update に渡す環境の home で伝える）。
   * dizzy なら先に DIZZY_MS だけ目を回し、home に入った時刻から数える（動きを減らす設定では呼び出し側が dizzy を false にする）
   */
  place(now: number, options: { dizzy?: boolean } = {}): void {
    this.x = 0;
    this.y = 0;
    this.leaving = false;
    this.selfReturned = false;
    this.talkPending = false;
    this.lastActive = now;
    this.enter(options.dizzy ? 'dizzy' : 'home', now);
  }

  /** 時間を進めて今の姿を返す（毎フレーム呼ぶ） */
  update(now: number, env: TripEnv): TripPose {
    this.env = env;
    const dt = Math.min(Math.max(now - this.lastUpdate, 0), MAX_DT_MS) / 1000;
    this.lastUpdate = now;

    const resting =
      this.state === 'home' ||
      this.state === 'lost' ||
      this.state === 'wake' ||
      this.state === 'held' ||
      this.state === 'thrown' ||
      this.state === 'dizzy' ||
      this.state === 'talk';
    if (env.reduced && !resting) {
      this.x = 0;
      this.y = 0;
      this.leaving = false;
      this.enter('home', now);
    }

    this.advance(now, dt, env);

    this.x = Math.min(Math.max(this.x, 0), this.outsideX());

    return this.pose(now, env);
  }

  private enter(state: TripState, now: number): void {
    // 話しかけられて帰ってきた（寝ぼけ・迷子・目を回すのが終わった、動きを減らす設定で家に戻されたときも）なら、
    // 家に入る代わりに talk に入る
    const talking = state === 'home' && this.talkPending;
    if (talking) this.talkPending = false;
    this.state = talking ? 'talk' : state;
    this.enteredAt = now;
  }

  /** 画面の外（キャンバスが完全に出る位置）までの、家からの距離 */
  private outsideX(): number {
    const env = this.env;
    if (!env) return 0;
    const out = this.dir === 1 ? env.viewportW - env.home.x : env.home.x + env.size;
    return Math.max(out, 0);
  }

  private isAsleep(now: number): boolean {
    if (this.state !== 'home') return false;
    // 自分で帰ってきたなら、最後の操作から SLEEP_MS 経っていても、着いてから SETTLE_MS は眠らない
    if (this.selfReturned) {
      return now >= Math.max(this.lastActive + SLEEP_MS, this.enteredAt + SETTLE_MS);
    }
    // 歩いて帰ってきたなら着いた時刻から数える（着いた瞬間に寝転ばない）
    return now - Math.max(this.lastActive, this.enteredAt) >= SLEEP_MS;
  }

  private advance(now: number, dt: number, env: TripEnv): void {
    const out = this.outsideX();
    const reveal = Math.round((env.size * PEEK_REVEAL_RATE) / DOT_CSS_PX) * DOT_CSS_PX;
    const peekX = Math.max(out - reveal, 0);
    // 画面に収まる高さまでに抑え、1 ドット（2 の倍数）に切り捨てる（余地が奇数でも、はみ出さず x・y の不変条件を保つ）
    const peekRoom = Math.max(env.viewportH - env.size - env.home.y, 0);
    const peekY = Math.min(PEEK_Y, Math.floor(peekRoom / DOT_CSS_PX) * DOT_CSS_PX);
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
        // 覗き終わって自分で帰ってきたとき（selfReturned）は、次の操作まで出かけない。
        // 操作のために帰ってきたとき（驚いた・ウインク・寝ぼけ・途中の操作）は、最後の操作が何十秒も前でも、
        // 着いた時刻（enteredAt）から OUT_MS 経つと出かける
        if (
          !env.reduced &&
          !this.selfReturned &&
          !this.isAsleep(now) &&
          now - Math.max(this.lastActive, this.enteredAt) >= OUT_MS
        ) {
          this.dir = env.home.x + env.size / 2 < env.viewportW / 2 ? -1 : 1;
          this.enter('walkOut', now);
        }
        break;
      case 'walkOut':
        this.x += step;
        if (this.x >= out) {
          this.x = out;
          this.y = peekY;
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
          this.leaving = true;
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
          this.enter('walkHome', now);
        }
        break;
      case 'wake':
        if (elapsed >= WAKE_MS) this.enter('home', now);
        break;
      case 'held':
      case 'thrown':
      case 'talk':
        this.x = 0;
        this.y = 0;
        break;
      case 'dizzy':
        this.x = 0;
        this.y = 0;
        if (elapsed >= DIZZY_MS) {
          // dizzy のあいだの操作で lastActive が進んでいても、home に入った時刻から数え直す
          this.lastActive = now;
          this.enter('home', now);
        }
        break;
      case 'walkHome':
        this.x -= step;
        if (this.x <= 0) {
          this.x = 0;
          this.y = 0;
          this.selfReturned = this.leaving;
          this.leaving = false;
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
      const base = LOOKS[this.state];
      // + 0 は -0（0 × −1）を 0 にする（toEqual や表示で -0 が出ないように）
      const facing = base.facing === null ? null : ((base.facing * this.dir + 0) as -2 | 0 | 2);
      look = { ...base, facing };
    }
    if (asleep) {
      look = { ...look, face: null, mark: null };
    } else if (this.state === 'home' && !env.reduced && now - this.scrolledAt < SCROLL_WALK_MS) {
      look = { ...look, walking: true };
    }
    return {
      state: this.state,
      // 左へ出かけているあいだは負。-0 にしない
      x: this.dir * snapToDot(this.x, this.outsideX()) + 0,
      y: this.y,
      ...look,
      asleep,
      lying: asleep && !env.reduced,
      lookAround: this.state === 'peeking' || (this.state === 'lost' && !env.reduced),
    };
  }
}
