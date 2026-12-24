import { describe, expect, it } from 'vitest';
import { entranceX } from '@/src/features/room/libs/entrance';
import { layoutRoom } from '@/src/features/room/libs/layout';
import {
  furnitureAt,
  LEAVE_MS,
  MAX_WALK_S,
  RoomController,
  type RoomEnv,
  type RoomPose,
  STEP_DOTS,
  VISIT_MS,
  WAKE_MS,
  WALK_SPEED,
  WANDER_AFTER_MS,
} from '@/src/features/room/libs/roomController';

const layout = layoutRoom(640, 368);
const day: RoomEnv = { layout, instant: false, night: false, hasDreams: true };
const night: RoomEnv = { ...day, night: true };
const instant: RoomEnv = { ...day, instant: true };
const FRAME = 1000 / 15;
const t0 = 10_000;

const spot = (id: string): number => {
  const found = layout.furniture.find((f) => f.id === id);
  if (!found) throw new Error(`${id} が無い`);
  return found.spotX;
};

/** from から to まで 1 フレームずつ進め、最後の姿を返す */
function run(c: RoomController, from: number, to: number, env: RoomEnv): RoomPose {
  for (let now = from; now < to; now += FRAME) c.update(now, env);
  return c.update(to, env);
}

/** 条件を満たすまで進める（上限 60 秒） */
function advanceUntil(
  c: RoomController,
  env: RoomEnv,
  from: number,
  done: (pose: RoomPose) => boolean
): { pose: RoomPose; now: number } {
  for (let now = from; now <= from + 60_000; now += FRAME) {
    const pose = c.update(now, env);
    if (done(pose)) return { pose, now };
  }
  throw new Error('条件を満たさなかった');
}

/** 昼に始めて、机に座っている controller */
function started(env: RoomEnv = day): RoomController {
  const c = new RoomController(t0);
  c.update(t0, env);
  return c;
}

describe('RoomController（始まり）', () => {
  it.each([
    ['昼', day],
    ['夜', night],
  ])('ドアから入ったときは、%sでも真ん中に立って始まる', (_, env) => {
    const pose = new RoomController(t0, true).update(t0, env);
    expect(pose).toMatchObject({
      state: 'idle',
      x: entranceX(layout),
      lying: false,
      asleep: false,
      coverY: null,
    });
  });

  it('昼は机の椅子に座ってパソコンの方を向き（背中を見せ、背もたれより下は隠れる）、吹き出しは出さない', () => {
    const pose = started().update(t0 + FRAME, day);
    expect(pose).toMatchObject({
      state: 'visiting',
      x: layout.seat.x,
      footY: layout.seat.y,
      facing: 'back',
      coverY: layout.seat.backTop,
      panel: null,
    });
  });

  it('夜はベッドで寝転んで眠っている', () => {
    const c = new RoomController(t0);
    expect(c.update(t0, night)).toMatchObject({
      state: 'sleeping',
      x: layout.pillow.x,
      footY: layout.pillow.y,
      lying: true,
      asleep: true,
    });
  });

  it('最初の update より前の操作は無視する', () => {
    const c = new RoomController(t0);
    c.press(1, t0);
    c.walkTo(300, t0);
    expect(c.examine('desk', t0)).toBeNull();
    c.talk(t0, null);
    expect(c.update(t0, day).state).toBe('visiting');
  });
});

describe('RoomController（矢印キー）', () => {
  it('押しているあいだ、その向きへ歩き、離すと止まる', () => {
    const c = started();
    const x0 = c.update(t0, day).x;
    c.press(1, t0);
    const walking = run(c, t0, t0 + 1000, day);
    expect(walking).toMatchObject({ state: 'stepping', walking: true, facing: 2 });
    expect(walking.x).toBeCloseTo(x0 + WALK_SPEED, -1);
    c.release(1, t0 + 1000);
    const stopped = c.update(t0 + 1000 + FRAME, day);
    expect(stopped).toMatchObject({ state: 'idle', walking: false });
    expect(stopped.x).toBe(walking.x);
  });

  it('反対の向きのキーを離しても止まらない', () => {
    const c = started();
    c.press(-1, t0);
    c.release(1, t0 + 100);
    expect(c.update(t0 + 200, day)).toMatchObject({ state: 'stepping', facing: -2 });
  });

  it('壁の手前で止まる', () => {
    const c = started();
    c.press(-1, t0);
    const pose = run(c, t0, t0 + 20_000, day);
    expect(pose.x).toBe(layout.minX);
  });

  it('動きを減らす設定では、1 回押すごとに STEP_DOTS だけ瞬間移動する', () => {
    const c = started(instant);
    const x0 = c.update(t0, instant).x;
    c.press(1, t0);
    expect(c.update(t0 + FRAME, instant)).toMatchObject({
      state: 'idle',
      x: x0 + STEP_DOTS,
      walking: false,
    });
  });
});

describe('RoomController（クリックで歩く）', () => {
  it('床をクリックすると、その x まで歩いて立つ', () => {
    const c = started();
    c.walkTo(300, t0);
    expect(c.update(t0 + FRAME, day)).toMatchObject({ state: 'walking', walking: true, facing: 2 });
    const { pose } = advanceUntil(c, day, t0, (p) => p.state === 'idle');
    expect(pose.x).toBe(300);
    expect(pose.footY).toBe(layout.walkY);
  });

  it('遠くても MAX_WALK_S で着く', () => {
    const c = started();
    c.walkTo(layout.maxX, t0);
    const { now } = advanceUntil(c, day, t0, (p) => p.state === 'idle');
    expect(now - t0).toBeLessThanOrEqual(MAX_WALK_S * 1000 + FRAME * 2);
  });

  it('部屋の外の x は、歩ける範囲に収める', () => {
    const c = started(instant);
    c.walkTo(-100, t0);
    expect(c.update(t0 + FRAME, instant).x).toBe(layout.minX);
    c.walkTo(10_000, t0 + FRAME);
    expect(c.update(t0 + 2 * FRAME, instant).x).toBe(layout.maxX);
  });

  it('動きを減らす設定では、すぐにその x にいる', () => {
    const c = started(instant);
    c.walkTo(300, t0);
    expect(c.update(t0 + FRAME, instant)).toMatchObject({ state: 'idle', x: 300 });
  });
});

describe('RoomController（調べる）', () => {
  it('パソコン: 机まで歩いて椅子に座り、最新の投稿の吹き出しを出す', () => {
    const c = started(instant);
    c.walkTo(400, t0);
    c.update(t0 + FRAME, instant);
    expect(c.examine('desk', t0 + FRAME)).toBe('pc');
    expect(c.update(t0 + 2 * FRAME, instant)).toMatchObject({
      state: 'using',
      panel: 'pc',
      x: layout.seat.x,
      footY: layout.seat.y,
      facing: 'back',
      coverY: layout.seat.backTop,
    });
  });

  it('椅子から立つと（吹き出しを閉じる・歩く・話す）、背中を見せず、体も隠れない', () => {
    const c = started(instant);
    c.examine('desk', t0);
    expect(c.update(t0 + FRAME, instant)).toMatchObject({ facing: 'back' });
    c.closePanel(t0 + FRAME);
    const standing = c.update(t0 + 2 * FRAME, instant);
    expect(standing).toMatchObject({ state: 'idle', x: layout.seat.x, footY: layout.walkY });
    expect(standing.facing).not.toBe('back');
    expect(standing.coverY).toBeNull();

    c.examine('desk', t0 + 2 * FRAME);
    c.update(t0 + 3 * FRAME, instant);
    c.talk(t0 + 3 * FRAME, null);
    expect(c.update(t0 + 4 * FRAME, instant)).toMatchObject({
      state: 'chatting',
      facing: 0,
      footY: layout.walkY,
      coverY: null,
    });

    const walking = started();
    walking.press(1, t0);
    expect(walking.update(t0 + FRAME, day)).toMatchObject({
      state: 'stepping',
      facing: 2,
      coverY: null,
    });
  });

  it('本棚: 本棚の前まで歩いて、スキルの吹き出しを出す', () => {
    const c = started();
    expect(c.examine('shelf', t0)).toBe('skills');
    const { pose } = advanceUntil(c, day, t0, (p) => p.state === 'using');
    expect(pose).toMatchObject({ panel: 'skills', x: spot('shelf'), footY: layout.walkY });
  });

  it('ベッド: ベッドまで歩いて寝転び、眠る', () => {
    const c = started();
    expect(c.examine('bed', t0)).toBe('sleep');
    const { pose } = advanceUntil(c, day, t0, (p) => p.state === 'sleeping');
    expect(pose).toMatchObject({ lying: true, asleep: true, x: layout.pillow.x });
  });

  it('家具を指定しなければ、立っている位置の家具を調べる', () => {
    const c = started(instant);
    c.walkTo(spot('shelf'), t0);
    c.update(t0 + FRAME, instant);
    expect(c.examine(null, t0 + FRAME)).toBe('skills');
    expect(c.update(t0 + 2 * FRAME, instant).panel).toBe('skills');
  });

  it('調べられる家具が無い場所・飾り（窓）では何もしない', () => {
    const c = started(instant);
    c.walkTo(spot('window'), t0);
    c.update(t0 + FRAME, instant);
    expect(c.examine(null, t0 + FRAME)).toBeNull();
    expect(c.examine('window', t0 + FRAME)).toBeNull();
    expect(c.update(t0 + 2 * FRAME, instant).state).toBe('idle');
  });

  it('吹き出しを閉じると、その場に立つ', () => {
    const c = started(instant);
    c.examine('shelf', t0);
    c.update(t0 + FRAME, instant);
    c.closePanel(t0 + FRAME);
    expect(c.update(t0 + 2 * FRAME, instant)).toMatchObject({
      state: 'idle',
      panel: null,
      x: spot('shelf'),
    });
  });

  it('吹き出しを出しているあいだは、ひとりで歩き出さない', () => {
    const c = started(instant);
    c.examine('desk', t0);
    expect(run(c, t0, t0 + WANDER_AFTER_MS * 3, instant).state).toBe('using');
  });

  it('矢印キーを押すと、吹き出しを閉じて歩き出す', () => {
    const c = started(instant);
    c.examine('shelf', t0);
    c.update(t0 + FRAME, instant);
    c.press(1, t0 + FRAME);
    expect(c.update(t0 + 2 * FRAME, instant)).toMatchObject({ state: 'idle', panel: null });
  });
});

describe('RoomController（眠る・起きる）', () => {
  /** ベッドで眠っている controller */
  function sleeping(): RoomController {
    const c = started(instant);
    c.examine('bed', t0);
    expect(c.update(t0 + FRAME, instant).state).toBe('sleeping');
    // ここからは歩く設定で動かす
    c.update(t0 + 2 * FRAME, day);
    return c;
  }

  it('眠っているあいだは、操作が無くてもそのまま眠る', () => {
    expect(run(sleeping(), t0, t0 + WANDER_AFTER_MS * 3, day).state).toBe('sleeping');
  });

  it('ポインターを動かしただけ（activity）では起きない', () => {
    const c = sleeping();
    c.activity(t0 + 1000);
    expect(c.update(t0 + 1100, day).state).toBe('sleeping');
  });

  it('動かすと起きてベッドの横に立ち、少しのあいだ寝ぼける', () => {
    const c = sleeping();
    c.press(-1, t0 + 1000);
    c.release(-1, t0 + 1000);
    const woke = c.update(t0 + 1000 + FRAME, day);
    expect(woke).toMatchObject({
      state: 'idle',
      lying: false,
      asleep: false,
      face: 'sleepy',
      mark: 'question',
    });
    expect(woke.x).toBe(spot('bed'));
    expect(c.update(t0 + 1000 + WAKE_MS + FRAME, day)).toMatchObject({ face: null, mark: null });
  });

  it('眠っているときにベッドをもう一度調べても、起きない', () => {
    const c = sleeping();
    expect(c.examine('bed', t0 + 1000)).toBe('sleep');
    expect(c.update(t0 + 1100, day).state).toBe('sleeping');
  });

  it('眠らせると夢を見て、閉じると夢を見ずに眠り続け、もう一度眠らせるとまた夢を見る', () => {
    const c = sleeping();
    expect(c.update(t0 + 1000, day)).toMatchObject({ state: 'sleeping', panel: 'dream' });
    c.closePanel(t0 + 1100);
    expect(c.update(t0 + 1200, day)).toMatchObject({ state: 'sleeping', panel: null });
    c.examine('bed', t0 + 1300);
    expect(c.update(t0 + 1400, day)).toMatchObject({ state: 'sleeping', panel: 'dream' });
    c.press(-1, t0 + 1500);
    expect(c.update(t0 + 1600, day).panel).toBeNull();
  });

  it('夢に出す投稿が無ければ、眠らせても夢を見ない', () => {
    const env: RoomEnv = { ...instant, hasDreams: false };
    const c = started(env);
    c.examine('bed', t0);
    expect(c.update(t0 + FRAME, env)).toMatchObject({ state: 'sleeping', panel: null });
  });

  it('夜にひとりで眠ったときは夢を見ず、ベッドで眠らせると見る', () => {
    const c = started(night);
    expect(c.update(t0 + FRAME, night)).toMatchObject({ state: 'sleeping', panel: null });
    c.examine('bed', t0 + 100);
    expect(c.update(t0 + 200, night)).toMatchObject({ state: 'sleeping', panel: 'dream' });
  });

  it('話しかけると起きて、話しているあいだは止まる', () => {
    const c = sleeping();
    c.talk(t0 + 1000, null);
    expect(run(c, t0 + 1000, t0 + 1000 + WANDER_AFTER_MS * 2, day)).toMatchObject({
      state: 'chatting',
      x: spot('bed'),
      facing: 0,
    });
    c.endTalk(t0 + 40_000);
    expect(c.update(t0 + 40_000 + FRAME, day).state).toBe('idle');
  });

  it('チャットログに隠れるところにいたら、ログの横まで歩いて出てきてから話す', () => {
    const c = started();
    const clear = spot('desk') + 60;
    c.talk(t0, clear);
    expect(c.update(t0 + FRAME, day)).toMatchObject({ state: 'walking', facing: 2 });
    const { pose } = advanceUntil(c, day, t0, (p) => p.state === 'chatting');
    expect(pose).toMatchObject({ x: clear, facing: 0 });
  });

  it('出てくる途中でログをたたむと、そこで止まって話さない', () => {
    const c = started();
    c.talk(t0, spot('desk') + 60);
    c.update(t0 + FRAME, day);
    c.endTalk(t0 + FRAME);
    expect(c.update(t0 + 2 * FRAME, day).state).toBe('idle');
  });
});

describe('RoomController（ひとりで動く）', () => {
  it('操作が無いまま WANDER_AFTER_MS 経つと、家具を見に歩き出す', () => {
    const c = started(instant);
    c.walkTo(300, t0);
    expect(c.update(t0 + WANDER_AFTER_MS - FRAME, instant).state).toBe('idle');
    const pose = c.update(t0 + WANDER_AFTER_MS, instant);
    expect(pose.state).toBe('visiting');
    expect(pose.x).not.toBe(300);
  });

  it('机 → 窓 → 水槽 → 本棚 → 植物 の順に、VISIT_MS ずつ見て回る', () => {
    const c = new RoomController(t0);
    const seen: number[] = [c.update(t0, instant).x];
    for (let i = 1; i <= 5; i++) seen.push(c.update(t0 + i * VISIT_MS, instant).x);
    expect(seen).toEqual([
      layout.seat.x,
      spot('window'),
      spot('tank'),
      spot('shelf'),
      spot('plant'),
      layout.seat.x,
    ]);
  });

  it('ひとりで歩くときは、操作より遅い', () => {
    const c = started();
    const pose = c.update(t0 + VISIT_MS, day);
    expect(pose.state).toBe('walking');
    const x0 = pose.x;
    const later = c.update(t0 + VISIT_MS + 1000, day);
    expect(Math.abs(later.x - x0)).toBeLessThan(WALK_SPEED);
  });

  it('夜は、操作が無いまま WANDER_AFTER_MS 経つとベッドへ行って眠る', () => {
    const c = new RoomController(t0);
    c.update(t0, night);
    // 起こしてすぐ離す
    c.press(-1, t0);
    c.release(-1, t0);
    expect(c.update(t0 + FRAME, night)).toMatchObject({ state: 'idle', lying: false });
    const { pose, now } = advanceUntil(c, night, t0, (p) => p.state === 'sleeping');
    expect(now - t0).toBeGreaterThanOrEqual(WANDER_AFTER_MS);
    expect(pose.lying).toBe(true);
  });

  it('話しているあいだは、ひとりで歩き出さない', () => {
    const c = started();
    c.talk(t0, null);
    expect(run(c, t0, t0 + WANDER_AFTER_MS * 2, day).state).toBe('chatting');
  });
});

describe('RoomController（画面の大きさが変わる）', () => {
  it('部屋が狭くなったら、歩ける範囲に収め、家具にいれば家具の位置に合わせる', () => {
    const c = started(instant);
    c.walkTo(layout.maxX, t0);
    c.update(t0 + FRAME, instant);
    const small = layoutRoom(195, 390);
    const env: RoomEnv = { layout: small, instant: true, night: false, hasDreams: true };
    expect(c.update(t0 + 2 * FRAME, env).x).toBe(small.maxX);
    c.examine('bed', t0 + 2 * FRAME);
    c.update(t0 + 3 * FRAME, env);
    expect(c.update(t0 + 4 * FRAME, instant).x).toBe(layout.pillow.x);
  });
});

describe('RoomController（時間の進み方・設定の切り替わり）', () => {
  it('前の update から長く空いても（タブが隠れていた）、進めるのは MAX_DT_MS の分だけで瞬間移動しない', () => {
    const c = started();
    c.walkTo(layout.maxX, t0);
    const x0 = c.update(t0 + FRAME, day).x;
    const pose = c.update(t0 + FRAME + 10_000, day);
    expect(pose.state).toBe('walking');
    // 遠くても MAX_WALK_S で着く速さ。0.25 秒ぶん（と丸め）より先には進まない
    const speed = Math.max(WALK_SPEED, (layout.maxX - spot('desk')) / MAX_WALK_S);
    expect(pose.x - x0).toBeGreaterThan(0);
    expect(pose.x - x0).toBeLessThanOrEqual(Math.ceil(speed * 0.25) + 1);
  });

  it('歩いている途中で、すぐ移る設定（動きを減らす・ナビを描けない）になると、すぐ着く', () => {
    const c = started();
    c.examine('shelf', t0);
    expect(c.update(t0 + FRAME, day).state).toBe('walking');
    expect(c.update(t0 + 2 * FRAME, instant)).toMatchObject({
      state: 'using',
      x: spot('shelf'),
      panel: 'skills',
    });
  });

  it('昼に家具を眺めているうちに夜になると、次はベッドへ行って眠る', () => {
    const c = started();
    expect(c.update(t0 + FRAME, night).state).toBe('visiting');
    const walking = c.update(t0 + VISIT_MS, night);
    expect(walking.state).toBe('walking');
    expect(walking.facing).toBe(2);
    const { pose } = advanceUntil(c, night, t0 + VISIT_MS, (p) => p.state === 'sleeping');
    expect(pose).toMatchObject({ lying: true, x: layout.pillow.x });
  });

  it('昼に立っているうちに夜になると、操作が無いまま WANDER_AFTER_MS 経ってベッドへ行く', () => {
    const c = started(instant);
    c.walkTo(300, t0);
    expect(c.update(t0 + FRAME, instant).state).toBe('idle');
    expect(c.update(t0 + WANDER_AFTER_MS - FRAME, { ...night, instant: true }).state).toBe('idle');
    expect(c.update(t0 + WANDER_AFTER_MS, { ...night, instant: true })).toMatchObject({
      state: 'sleeping',
      x: layout.pillow.x,
    });
  });

  it.each([
    ['desk', 'pc'],
    ['shelf', 'skills'],
  ] as const)('%s を調べているときにもう一度調べても、歩き直さずそのまま', (id, panel) => {
    const c = started(instant);
    c.examine(id, t0);
    const using = c.update(t0 + FRAME, instant);
    expect(using).toMatchObject({ state: 'using', panel });
    expect(c.examine(id, t0 + 2 * FRAME)).toBe(panel);
    expect(c.current).toEqual({ kind: 'using', id });
    expect(c.update(t0 + 3 * FRAME, day)).toMatchObject({ state: 'using', x: using.x, panel });
  });
});

describe('furnitureAt', () => {
  it('家具の外形の左右の範囲に入っていれば、その家具', () => {
    const shelf = layout.furniture.find((f) => f.id === 'shelf');
    expect(furnitureAt(layout, (shelf?.x ?? 0) + 1)?.id).toBe('shelf');
  });

  it('飾り（窓・植物）は返さない', () => {
    expect(furnitureAt(layout, spot('window'))).toBeNull();
  });
});

describe('レコードと出口のドア', () => {
  const layout = layoutRoom(421, 243);
  const small = layoutRoom(130, 100);
  const base = { layout, instant: false, night: false, hasDreams: false };
  const byId = (id: string) => {
    const found = layout.furniture.find((f) => f.id === id);
    if (!found) throw new Error(`${id} が無い`);
    return found;
  };
  const advance = (c: RoomController, from: number, until: number, env = base) => {
    let pose = c.update(from, env);
    for (let now = from; now <= until; now += 50) pose = c.update(now, env);
    return pose;
  };

  it('レコードの前まで歩いてから聴き、もう一度調べると止まる', () => {
    const c = new RoomController(0);
    c.update(0, base);
    c.examine('record', 0);
    expect(c.update(50, base)).toMatchObject({ state: 'walking', using: null });
    expect(advance(c, 50, 3000)).toMatchObject({ state: 'using', using: 'record', panel: null });
    c.examine('record', 3100);
    expect(c.update(3150, base)).toMatchObject({ state: 'idle', using: null });
  });

  it('レコードの前で ↑ を押すとかかり、もう一度押すと止まる', () => {
    const c = new RoomController(0);
    c.update(0, base);
    c.walkTo(byId('record').spotX, 0);
    expect(advance(c, 0, 3000)).toMatchObject({ state: 'idle', near: 'record' });
    expect(c.examine(null, 3050)).toBe('music');
    expect(advance(c, 3100, 3200).using).toBe('record');
    expect(c.examine(null, 3250)).toBe('music');
    expect(c.update(3300, base)).toMatchObject({ state: 'idle', using: null });
  });

  it('聴いているあいだは、ひとりで歩き出さない', () => {
    const c = new RoomController(0);
    c.update(0, base);
    c.examine('record', 0);
    expect(advance(c, 0, WANDER_AFTER_MS * 3).using).toBe('record');
  });

  it('レコードを置けない狭い部屋では、その場で聴く', () => {
    expect(small.furniture.some((f) => f.id === 'record')).toBe(false);
    const env = { ...base, layout: small };
    const c = new RoomController(0);
    const { x } = c.update(0, env);
    expect(c.examine('record', 0)).toBe('music');
    const pose = c.update(50, env);
    expect(pose.using).toBe('record');
    expect(Math.abs(pose.x - x)).toBeLessThanOrEqual(1);
  });

  it('動きを減らす設定では、体を揺らさない', () => {
    const env = { ...base, instant: true };
    const c = new RoomController(0);
    c.update(0, env);
    c.examine('record', 0);
    const poses = [100, 800, 1500, 2200].map((now) => c.update(now, env));
    expect(new Set(poses.map((p) => `${p.x}:${p.facing}`)).size).toBe(1);
  });

  it('ドアまで 1 秒ほどで歩き、中へ入ってからいなくなる', () => {
    const c = new RoomController(0);
    c.update(0, base);
    c.examine('door', 0);
    const entering = advance(c, 0, 1250);
    expect(entering).toMatchObject({ state: 'leaving', facing: 'back', using: 'door' });
    expect(entering.gone).toBe(false);
    expect(advance(c, 1250, 1250 + LEAVE_MS)).toMatchObject({ gone: true });
  });

  it('出ていったあともう一度ドアを調べると、出ていき直す', () => {
    const c = new RoomController(0);
    c.update(0, base);
    c.examine('door', 0);
    expect(advance(c, 0, 3000).gone).toBe(true);
    expect(c.examine('door', 3050)).toBe('leave');
    expect(c.update(3100, base).gone).toBe(false);
    expect(advance(c, 3100, 3100 + LEAVE_MS).gone).toBe(true);
  });

  it('ひとりで過ごすあいだは、レコードをかけず、部屋からも出ない', () => {
    const c = new RoomController(0);
    for (let now = 0; now < WANDER_AFTER_MS + VISIT_MS * 12; now += 100) {
      const pose = c.update(now, base);
      expect(pose.gone).toBe(false);
      expect(pose.using).toBeNull();
    }
  });
});
