import type { MarkName, NaviPose } from '@/src/features/mascot';
import type { RoomPanelKind } from '@/src/features/room/types';
import { entranceX } from './entrance';
import type { Furniture, FurnitureAction, FurnitureId, RoomLayout } from './layout';
import { TEMPO_BPM } from './tune';

/** 歩いて着いたときにすること */
export type Arrival =
  /** その場に立つ（床のクリック・矢印キー） */
  | { kind: 'stand' }
  | { kind: 'use'; id: FurnitureId }
  /** ひとりで見に行く（しばらく眺めてから次へ） */
  | { kind: 'visit'; id: FurnitureId }
  /** チャットログに隠れない場所まで出てきて話す */
  | { kind: 'talk' };

type UsingId = 'desk' | 'shelf' | 'record';

/** 部屋のナビの状態 */
export type RoomState =
  /** 立って待つ（操作が無いまま WANDER_AFTER_MS 経つと、ひとりで歩き出す） */
  | { kind: 'idle' }
  /** targetX へ歩く。速さはドット／秒 */
  | { kind: 'walking'; targetX: number; speed: number; arrival: Arrival }
  /** 矢印キーを押しているあいだ、その向きへ歩き続ける */
  | { kind: 'stepping'; dir: -1 | 1 }
  /** パソコン（椅子に座る）・本棚を調べて吹き出しを出しているか、レコードを聴いている */
  | { kind: 'using'; id: UsingId }
  /** ひとりで家具を見ている。until を過ぎたら次の家具へ */
  | { kind: 'visiting'; id: FurnitureId; until: number }
  | { kind: 'sleeping'; dreaming: boolean }
  /** ドアから出ていく。since から LEAVE_MS 経つと、部屋からいなくなる */
  | { kind: 'leaving'; since: number }
  /** チャットで話している。その場で止まる（歩かせる・調べると終わる） */
  | { kind: 'chatting' };

type RoomStateName = RoomState['kind'];

/** 毎フレーム渡す、部屋の配置と設定 */
export type RoomEnv = {
  layout: RoomLayout;
  /** 歩かずに瞬間移動する（動きを減らす設定・ナビを描けないとき） */
  instant: boolean;
  /** 日本時間の夜。ひとりで動き出すときは、ベッドへ行って眠る */
  night: boolean;
  hasDreams: boolean;
};

/** 部屋のナビの姿。位置は部屋のドット（x は体の中心、footY は足の下端の行） */
export type RoomPose = {
  state: RoomStateName;
  x: number;
  footY: number;
  facing: NaviPose['facing'];
  walking: boolean;
  lying: boolean;
  asleep: boolean;
  lookAround: boolean;
  face: NaviPose['face'];
  mark: MarkName | null;
  panel: RoomPanelKind | null;
  /** この行（部屋のドット）より下の体は、手前の椅子の背もたれに隠れる。null なら隠れない */
  coverY: number | null;
  /** 立ち止まっているとき、↑ で調べられる家具（examine(null) の対象）。歩いている・家具を使っている・話しているときは null */
  near: FurnitureId | null;
  /** 今使っている家具（調べている・聴いている・眠っている・通っている） */
  using: FurnitureId | null;
  /** ドアの向こうへ出ていった */
  gone: boolean;
};

/** 操作が無いまま、ひとりで歩き出すまでの時間 */
export const WANDER_AFTER_MS = 15_000;
/** ひとりで家具を見ている時間 */
export const VISIT_MS = 8_000;
/** 起こされてから、寝ぼけた顔（半目と ?）をしている時間 */
export const WAKE_MS = 700;
/** 操作で歩く速さの下限（ドット／秒。1 ドット 2px で 96px／秒） */
export const WALK_SPEED = 48;
/** 操作で歩くとき、遠くてもこの時間で着くよう速める（秒） */
export const MAX_WALK_S = 2.5;
const WANDER_SPEED = 24;
/** 部屋を出るときは、ドアまでこの時間で着くよう速める（秒） */
const MAX_LEAVE_WALK_S = 1;
/** ドアの前からドアの向こうへ入る時間 */
export const LEAVE_MS = 400;
/** レコードに合わせて体を揺らす間隔（1 拍） */
const SWAY_MS = 60_000 / TEMPO_BPM;
/** 瞬間移動のとき、矢印キー 1 回で動く量（ドット） */
export const STEP_DOTS = 16;
/** 1 回の update で進める時間の上限（タブが隠れて止まっていても、戻ったときに瞬間移動しない） */
const MAX_DT_MS = 250;
/** 「ここ」にある家具とみなす、家具の立つ位置からの距離（ドット） */
const NEAR_DOTS = 12;
const PANELS: Record<UsingId, RoomPanelKind | null> = {
  desk: 'pc',
  shelf: 'skills',
  record: null,
};
/** ひとりで見に行く順番（部屋に無いものは飛ばす） */
const WANDER_ORDER: readonly FurnitureId[] = ['desk', 'window', 'tank', 'shelf', 'plant'];

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), Math.max(min, max));

const findFurniture = (layout: RoomLayout, id: FurnitureId): Furniture | undefined =>
  layout.furniture.find((f) => f.id === id);

/**
 * ナビが立っている位置で調べられる、床の家具。外形の左右の範囲に入っているもの、
 * 無ければ立つ位置が NEAR_DOTS 以内でいちばん近いもの
 */
export function furnitureAt(layout: RoomLayout, x: number): Furniture | null {
  const actionable = layout.furniture.filter((f) => f.action !== null && f.mount === 'floor');
  const inside = actionable.find((f) => x >= f.x && x < f.x + f.width);
  if (inside) return inside;
  let best: Furniture | null = null;
  for (const f of actionable) {
    const d = Math.abs(f.spotX - x);
    if (d <= NEAR_DOTS && (best === null || d < Math.abs(best.spotX - x))) best = f;
  }
  return best;
}

/**
 * ナビの部屋の状態機械。DOM・時計・乱数を持たない純粋な計算で、時刻と部屋の配置は呼び出し側が渡す。
 *
 * - 操作（矢印キー・クリック・ボタン）は press・release・walkTo・examine・talk で受け、眠っていれば起こす
 * - 操作が無いまま WANDER_AFTER_MS 経つと、家具を順に見て回る（夜はベッドへ行って眠る）
 * - 位置は最初の update で決める（昼は机、夜はベッドで眠っている。ドアから入ったときは真ん中に立つ）。それより前の操作は無視する
 */
export class RoomController {
  private state: RoomState = { kind: 'idle' };
  /** 体の中心（ドット）。最初の update まで null */
  private x: number | null = null;
  /** 最後に歩いた向き（止まったあとも、その向きのまま立つ） */
  private dir: -1 | 1 = 1;
  private lastInput: number;
  private lastUpdate: number;
  private wokeAt = Number.NEGATIVE_INFINITY;
  private wanderIndex = 0;
  private env: RoomEnv | null = null;

  constructor(
    now: number,
    private readonly entered = false
  ) {
    this.lastInput = now;
    this.lastUpdate = now;
  }

  /** 今の状態（テスト・data-room-state 用） */
  get current(): RoomState {
    return this.state;
  }

  /** ポインターを動かした・キーを押したなど、ナビを動かさない操作。ひとりで歩き出すまでの時間を数え直す */
  activity(now: number): void {
    this.lastInput = now;
  }

  /** 矢印キー（A・D）を押した。押しているあいだ、その向きへ歩く（瞬間移動のときは STEP_DOTS だけ動く） */
  press(dir: -1 | 1, now: number): void {
    const env = this.env;
    if (!env || this.x === null) return;
    this.command(now);
    this.dir = dir;
    if (env.instant) {
      this.x = this.clampX(this.x + dir * STEP_DOTS, env.layout);
      this.state = { kind: 'idle' };
      return;
    }
    this.state = { kind: 'stepping', dir };
  }

  /** 矢印キーを離した */
  release(dir: -1 | 1, now: number): void {
    this.lastInput = now;
    if (this.state.kind === 'stepping' && this.state.dir === dir) this.state = { kind: 'idle' };
  }

  /** 床（や飾り）をクリックした。その x（ドット）へ歩いて立つ */
  walkTo(x: number, now: number): void {
    const env = this.env;
    if (!env) return;
    this.command(now);
    this.startWalk(this.clampX(x, env.layout), { kind: 'stand' }, now, true);
  }

  /**
   * 家具を調べる。id が無ければ、立っている位置の家具（furnitureAt）。
   * 調べられる家具が無ければ何もせず null を返す。レコードは、かかっていれば止め、置けない狭い部屋ではその場で聴く
   */
  examine(id: FurnitureId | null, now: number): FurnitureAction | null {
    const env = this.env;
    if (!env || this.x === null) return null;
    const target = id ? findFurniture(env.layout, id) : furnitureAt(env.layout, this.x);
    if (target?.id === 'record' && this.isAt('record')) {
      this.closePanel(now);
      return 'music';
    }
    if (id === 'record' && !target) {
      if (this.isAt(id)) this.closePanel(now);
      else {
        this.command(now);
        this.state = { kind: 'using', id };
      }
      return 'music';
    }
    if (!target || target.action === null) return null;
    // 出ていったあともページが移っていなければ、もう一度出ていき直す（移る処理をもう一度呼ぶため）
    if (this.state.kind === 'leaving' && target.id === 'door') {
      if (now - this.state.since >= LEAVE_MS) this.state = { kind: 'leaving', since: now };
      return target.action;
    }
    if (this.isAt(target.id)) {
      this.lastInput = now;
      if (this.state.kind === 'sleeping') this.sleepAndDream(env.hasDreams);
      return target.action;
    }
    this.command(now);
    this.startWalk(target.spotX, { kind: 'use', id: target.id }, now, true);
    return target.action;
  }

  /**
   * チャットで話しかけた。眠っていれば起こし、その場で止まって話す。
   * チャットログに隠れているなら、隠れない x（部屋のドット。talkSpot）まで歩いて出てきてから話す（null なら動かない）
   */
  talk(now: number, spotX: number | null): void {
    const env = this.env;
    if (!env || this.x === null) return;
    this.command(now);
    const targetX = this.clampX(spotX ?? this.x, env.layout);
    this.startWalk(targetX, { kind: 'talk' }, now, true);
  }

  /** チャットログをたたんだ */
  endTalk(now: number): void {
    this.lastInput = now;
    const s = this.state;
    const talking = s.kind === 'chatting' || (s.kind === 'walking' && s.arrival.kind === 'talk');
    if (talking) this.state = { kind: 'idle' };
  }

  closePanel(now: number): void {
    this.lastInput = now;
    if (this.state.kind === 'using') this.state = { kind: 'idle' };
    else if (this.state.kind === 'sleeping') this.state = { kind: 'sleeping', dreaming: false };
  }

  /** 時刻を進めて、今の姿を返す */
  update(now: number, env: RoomEnv): RoomPose {
    const dt = clamp(now - this.lastUpdate, 0, MAX_DT_MS) / 1000;
    this.lastUpdate = now;
    this.env = env;
    const { layout } = env;

    if (this.x === null) {
      // 昼は机で座って、夜はベッドで眠って待っている
      if (this.entered) {
        this.x = entranceX(layout);
      } else if (env.night) {
        this.x = findFurniture(layout, 'bed')?.spotX ?? layout.minX;
        this.state = { kind: 'sleeping', dreaming: false };
      } else {
        this.x = findFurniture(layout, 'desk')?.spotX ?? layout.minX;
        this.state = { kind: 'visiting', id: 'desk', until: now + VISIT_MS };
      }
    }
    // 画面の大きさが変わったら、部屋の内側に収める（家具にいるときは、家具の位置に合わせる）
    this.x = this.clampX(this.x, layout);
    const at = this.furnitureOfState(layout);
    if (at) this.x = at.spotX;

    const s = this.state;
    switch (s.kind) {
      case 'walking': {
        const target = this.clampX(s.targetX, layout);
        const step = s.speed * dt;
        if (env.instant || Math.abs(target - this.x) <= step) {
          this.x = target;
          this.arrive(s.arrival, now);
        } else {
          this.dir = target > this.x ? 1 : -1;
          this.x += this.dir * step;
        }
        break;
      }
      case 'stepping':
        if (env.instant) {
          this.state = { kind: 'idle' };
          break;
        }
        this.x = this.clampX(this.x + s.dir * WALK_SPEED * dt, layout);
        break;
      case 'idle':
        if (now - this.lastInput >= WANDER_AFTER_MS) this.wander(now);
        break;
      case 'visiting':
        if (now >= s.until) this.wander(now);
        break;
      default:
        break;
    }
    return this.pose(now, layout);
  }

  /** ナビを動かす操作の共通の処理。眠っていれば起こしてベッドの横に立たせ、ひとりで歩き出すまでの時間を数え直す */
  private command(now: number): void {
    this.lastInput = now;
    const env = this.env;
    if (this.state.kind === 'sleeping') {
      this.wokeAt = now;
      if (env) this.x = findFurniture(env.layout, 'bed')?.spotX ?? this.x;
    }
    this.state = { kind: 'idle' };
  }

  private sleepAndDream(hasDreams: boolean): void {
    this.state = { kind: 'sleeping', dreaming: hasDreams };
  }

  private isAt(id: FurnitureId): boolean {
    const s = this.state;
    if (s.kind === 'using') return s.id === id;
    if (s.kind === 'sleeping') return id === 'bed';
    if (s.kind === 'leaving') return id === 'door';
    return false;
  }

  /** 家具にいる状態（調べている・見ている・眠っている）なら、その家具 */
  private furnitureOfState(layout: RoomLayout): Furniture | undefined {
    const s = this.state;
    if (s.kind === 'using' || s.kind === 'visiting') return findFurniture(layout, s.id);
    if (s.kind === 'sleeping') return findFurniture(layout, 'bed');
    if (s.kind === 'leaving') return findFurniture(layout, 'door');
    return undefined;
  }

  private clampX(x: number, layout: RoomLayout): number {
    return clamp(x, layout.minX, layout.maxX);
  }

  private startWalk(targetX: number, arrival: Arrival, now: number, byUser: boolean): void {
    const env = this.env;
    if (!env || this.x === null) return;
    const distance = Math.abs(targetX - this.x);
    if (env.instant || distance < 0.5) {
      this.x = targetX;
      this.arrive(arrival, now);
      return;
    }
    const maxWalkS =
      arrival.kind === 'use' && arrival.id === 'door' ? MAX_LEAVE_WALK_S : MAX_WALK_S;
    const speed = byUser ? Math.max(WALK_SPEED, distance / maxWalkS) : WANDER_SPEED;
    this.dir = targetX > this.x ? 1 : -1;
    this.state = { kind: 'walking', targetX, speed, arrival };
  }

  private arrive(arrival: Arrival, now: number): void {
    switch (arrival.kind) {
      case 'stand':
        this.state = { kind: 'idle' };
        return;
      case 'use':
        if (arrival.id === 'bed') this.sleepAndDream(this.env?.hasDreams ?? false);
        else if (arrival.id === 'door') this.state = { kind: 'leaving', since: now };
        else if (arrival.id === 'desk' || arrival.id === 'shelf' || arrival.id === 'record')
          this.state = { kind: 'using', id: arrival.id };
        else this.state = { kind: 'idle' };
        return;
      case 'visit':
        if (arrival.id === 'bed') this.state = { kind: 'sleeping', dreaming: false };
        else this.state = { kind: 'visiting', id: arrival.id, until: now + VISIT_MS };
        return;
      case 'talk':
        this.state = { kind: 'chatting' };
        return;
    }
  }

  /** ひとりで次の家具へ歩き出す。夜はベッドへ行って眠る */
  private wander(now: number): void {
    const env = this.env;
    if (!env || this.x === null) return;
    const { layout } = env;
    if (env.night) {
      const bed = findFurniture(layout, 'bed');
      if (bed) {
        this.startWalk(bed.spotX, { kind: 'visit', id: 'bed' }, now, false);
        return;
      }
    }
    const order = WANDER_ORDER.filter((id) => findFurniture(layout, id));
    if (order.length === 0) return;
    const current = this.state.kind === 'visiting' ? order.indexOf(this.state.id) : -1;
    const next = current >= 0 ? (current + 1) % order.length : this.wanderIndex % order.length;
    this.wanderIndex = next + 1;
    const target = findFurniture(layout, order[next]);
    if (target) this.startWalk(target.spotX, { kind: 'visit', id: target.id }, now, false);
  }

  private pose(now: number, layout: RoomLayout): RoomPose {
    const s = this.state;
    const x = this.x ?? layout.minX;
    const drowsy = now - this.wokeAt < WAKE_MS;
    const base: RoomPose = {
      state: s.kind,
      x: Math.round(x),
      footY: layout.walkY,
      facing: null,
      walking: false,
      lying: false,
      asleep: false,
      lookAround: false,
      face: drowsy ? 'sleepy' : null,
      mark: drowsy ? 'question' : null,
      panel: null,
      coverY: null,
      near: null,
      using: null,
      gone: false,
    };
    switch (s.kind) {
      case 'walking':
      case 'stepping':
        return { ...base, facing: this.dir === 1 ? 2 : -2, walking: true };
      case 'idle':
        // ひとりで過ごすあいだは idle を通らないので、操作で立ち止まったときと、ドアから入ったときだけになる
        return { ...base, near: furnitureAt(layout, x)?.id ?? null };
      case 'chatting':
        return { ...base, facing: 0 };
      case 'sleeping':
        return {
          ...base,
          x: layout.pillow.x,
          footY: layout.pillow.y,
          lying: true,
          asleep: true,
          face: null,
          mark: null,
          panel: s.dreaming ? 'dream' : null,
          using: 'bed',
        };
      case 'leaving': {
        const progress = this.env?.instant ? 1 : clamp((now - s.since) / LEAVE_MS, 0, 1);
        return {
          ...base,
          footY: Math.round(layout.walkY + (layout.backY - layout.walkY) * progress),
          facing: 'back',
          walking: true,
          using: 'door',
          gone: progress >= 1,
        };
      }
      case 'using':
      case 'visiting': {
        const using = s.kind === 'using' ? s.id : null;
        const panel: RoomPanelKind | null = using ? PANELS[using] : null;
        if (using === 'record') {
          const beat = this.env?.instant ? 0 : Math.floor(now / SWAY_MS) % 4;
          return {
            ...base,
            x: base.x + [0, 1, 0, -1][beat],
            facing: ([0, 2, 0, -2] as const)[beat],
            face: base.face ?? 'smile',
            mark: base.mark ?? 'note',
            using,
          };
        }
        if (s.id === 'desk') {
          // 机の真ん中の椅子に座ってパソコンの方を向き、背中を見せる（背もたれより下の体は隠れる）
          const { seat } = layout;
          return {
            ...base,
            x: seat.x,
            footY: seat.y,
            facing: 'back',
            coverY: seat.backTop,
            panel,
            using,
          };
        }
        if (s.id === 'window') return { ...base, facing: 0, lookAround: true, panel };
        if (s.id === 'plant' || s.id === 'tank') {
          const item = findFurniture(layout, s.id);
          const toward = item && item.x + item.width / 2 < x ? -2 : 2;
          return { ...base, facing: toward, face: base.face ?? 'smile', panel };
        }
        return { ...base, facing: 0, panel, using };
      }
    }
  }
}
