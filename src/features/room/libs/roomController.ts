import type { MarkName, NaviPose } from '@/src/features/mascot';
import type { RoomPanelKind } from '@/src/features/room/types';
import type { Furniture, FurnitureAction, FurnitureId, RoomLayout } from './layout';

/** 歩いて着いたときにすること */
export type Arrival =
  /** その場に立つ（床のクリック・矢印キー） */
  | { kind: 'stand' }
  /** 家具を調べる（パソコン・本棚は吹き出しを出し、ベッドは眠って夢を見る） */
  | { kind: 'use'; id: FurnitureId }
  /** ひとりで見に行く（しばらく眺めてから次へ） */
  | { kind: 'visit'; id: FurnitureId }
  /** チャットログに隠れない場所まで出てきて話す */
  | { kind: 'talk' };

/** 吹き出しを出して調べている家具 */
export type UsingId = 'desk' | 'shelf';

/** 部屋のナビの状態 */
export type RoomState =
  /** 立って待つ（操作が無いまま WANDER_AFTER_MS 経つと、ひとりで歩き出す） */
  | { kind: 'idle' }
  /** targetX へ歩く。速さはドット／秒 */
  | { kind: 'walking'; targetX: number; speed: number; arrival: Arrival }
  /** 矢印キーを押しているあいだ、その向きへ歩き続ける */
  | { kind: 'stepping'; dir: -1 | 1 }
  /** パソコン（椅子に座る）・本棚を調べて、吹き出しを出している */
  | { kind: 'using'; id: UsingId }
  /** ひとりで家具を見ている。until を過ぎたら次の家具へ */
  | { kind: 'visiting'; id: FurnitureId; until: number }
  /** ベッドで寝転んで眠る。動かすと起きる。操作で眠らせたときは夢を見て、吹き出しを出す（ひとりで眠ったときは見ない） */
  | { kind: 'sleeping'; dreaming: boolean }
  /** チャットで話している。その場で止まる（歩かせる・調べると終わる） */
  | { kind: 'chatting' };

export type RoomStateName = RoomState['kind'];

/** 毎フレーム渡す、部屋の配置と設定 */
export type RoomEnv = {
  layout: RoomLayout;
  /** 歩かずに瞬間移動する（動きを減らす設定・ナビを描けないとき） */
  instant: boolean;
  /** 日本時間の夜。ひとりで動き出すときは、ベッドへ行って眠る */
  night: boolean;
  /** 夢に出す投稿がある。無ければ、眠らせても夢を見ない */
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
  /** 出している吹き出し */
  panel: RoomPanelKind | null;
  /** この行（部屋のドット）より下の体は、手前の椅子の背もたれに隠れる。null なら隠れない */
  coverY: number | null;
  /** 立ち止まっているとき、↑ で調べられる家具（examine(null) の対象）。歩いている・家具を使っている・話しているときは null */
  near: FurnitureId | null;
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
/** ひとりで歩く速さ（ドット／秒） */
export const WANDER_SPEED = 24;
/** 瞬間移動のとき、矢印キー 1 回で動く量（ドット） */
export const STEP_DOTS = 16;
/** 1 回の update で進める時間の上限（タブが隠れて止まっていても、戻ったときに瞬間移動しない） */
const MAX_DT_MS = 250;
/** 「ここ」にある家具とみなす、家具の立つ位置からの距離（ドット） */
const NEAR_DOTS = 12;
/** ひとりで見に行く順番（部屋に無いものは飛ばす） */
const WANDER_ORDER: readonly FurnitureId[] = ['desk', 'window', 'shelf', 'plant'];

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), Math.max(min, max));

const findFurniture = (layout: RoomLayout, id: FurnitureId): Furniture | undefined =>
  layout.furniture.find((f) => f.id === id);

/**
 * ナビが立っている位置で調べられる家具。外形の左右の範囲に入っているもの、
 * 無ければ立つ位置が NEAR_DOTS 以内でいちばん近いもの
 */
export function furnitureAt(layout: RoomLayout, x: number): Furniture | null {
  const actionable = layout.furniture.filter((f) => f.action !== null);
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
 * - 位置は最初の update で決める（昼は机、夜はベッドで眠っている）。それより前の操作は無視する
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

  constructor(now: number) {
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
   * 家具まで歩いてから、パソコン・本棚は吹き出しを出し、ベッドは眠って夢を見る。
   * 調べられる家具が無ければ何もせず null を返す
   */
  examine(id: FurnitureId | null, now: number): FurnitureAction | null {
    const env = this.env;
    if (!env || this.x === null) return null;
    const target = id ? findFurniture(env.layout, id) : furnitureAt(env.layout, this.x);
    if (!target || target.action === null) return null;
    // 調べている・眠っているところで同じ家具をもう一度調べても、そのまま
    if (this.isAt(target.id)) {
      this.lastInput = now;
      // ひとりで眠っていた・夢を閉じたあとなら、夢を見せる
      if (this.state.kind === 'sleeping') this.state = this.dream(env);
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

  /** 吹き出しを閉じた。パソコン・本棚なら前に立ち、夢なら夢を見ずに眠り続ける */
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
      if (env.night) {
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

  /** 操作で眠らせた状態。夢に出す投稿があれば夢を見る */
  private dream(env: RoomEnv | null): RoomState {
    return { kind: 'sleeping', dreaming: env?.hasDreams ?? false };
  }

  private isAt(id: FurnitureId): boolean {
    const s = this.state;
    if (s.kind === 'using') return s.id === id;
    if (s.kind === 'sleeping') return id === 'bed';
    return false;
  }

  /** 家具にいる状態（調べている・見ている・眠っている）なら、その家具 */
  private furnitureOfState(layout: RoomLayout): Furniture | undefined {
    const s = this.state;
    if (s.kind === 'using' || s.kind === 'visiting') return findFurniture(layout, s.id);
    if (s.kind === 'sleeping') return findFurniture(layout, 'bed');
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
    const speed = byUser ? Math.max(WALK_SPEED, distance / MAX_WALK_S) : WANDER_SPEED;
    this.dir = targetX > this.x ? 1 : -1;
    this.state = { kind: 'walking', targetX, speed, arrival };
  }

  private arrive(arrival: Arrival, now: number): void {
    switch (arrival.kind) {
      case 'stand':
        this.state = { kind: 'idle' };
        return;
      case 'use':
        if (arrival.id === 'bed') this.state = this.dream(this.env);
        else if (arrival.id === 'desk' || arrival.id === 'shelf')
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
    };
    switch (s.kind) {
      case 'walking':
      case 'stepping':
        return { ...base, facing: this.dir === 1 ? 2 : -2, walking: true };
      case 'idle':
        // ひとりで過ごすあいだは idle を通らないので、操作で立ち止まったときだけになる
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
        };
      case 'using':
      case 'visiting': {
        const panel: RoomPanelKind | null =
          s.kind === 'using' ? (s.id === 'desk' ? 'pc' : 'skills') : null;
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
          };
        }
        if (s.id === 'window') return { ...base, facing: 0, lookAround: true, panel };
        if (s.id === 'plant') {
          const plant = findFurniture(layout, 'plant');
          const toward = plant && plant.x + plant.width / 2 < x ? -2 : 2;
          return { ...base, facing: toward, face: base.face ?? 'smile', panel };
        }
        return { ...base, facing: 0, panel };
      }
    }
  }
}
