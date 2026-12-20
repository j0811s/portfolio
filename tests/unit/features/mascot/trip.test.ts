import { describe, expect, it } from 'vitest';
import {
  DIZZY_MS,
  LOST_MS,
  OUT_MS,
  SCROLL_WALK_MS,
  SETTLE_MS,
  SLEEP_MS,
  TripController,
  type TripEnv,
  type TripPose,
} from '@/src/features/mascot/libs/trip';

const t0 = 1000;
const FRAME = 1000 / 15;
/** 家が画面の右半分にある（右の端へ出かける。外までの距離は 1280 - 1180 = 100px、覗く位置は 50px） */
const env: TripEnv = {
  viewportW: 1280,
  viewportH: 800,
  size: 80,
  reduced: false,
  home: { x: 1180, y: 20 },
};
/** 家が画面の左半分にある（左の端へ出かける。外までの距離は 20 + 80 = 100px、覗く位置は -50px） */
const leftEnv: TripEnv = { ...env, home: { x: 20, y: 20 } };
/** 家が左半分にあり、画面が広くて遠い（外まで 1260px。歩きに 21 秒かかる） */
const wideEnv: TripEnv = { ...env, viewportW: 2560 };
/** 右の外までの歩き（ミリ秒） */
const WALK_MS = (100 / 60) * 1000;

/** 最大でこの時間（ミリ秒）まで進める。回帰したときにテストが止まらないようにする */
const LIMIT_MS = 120_000;

/** from〜to を 1/15 秒刻みで update し、最後（to ちょうど）の姿を返す */
function run(
  c: TripController,
  from: number,
  to: number,
  e: TripEnv,
  each?: (p: TripPose) => void
): TripPose {
  let pose = c.update(from, e);
  each?.(pose);
  for (let t = from + FRAME; t < to; t += FRAME) {
    pose = c.update(t, e);
    each?.(pose);
  }
  pose = c.update(to, e);
  each?.(pose);
  return pose;
}

/** done になるまで 1/15 秒刻みで進める。LIMIT_MS 進んでも終わらなければ失敗する */
function advanceUntil(
  c: TripController,
  e: TripEnv,
  from: number,
  done: (p: TripPose) => boolean
): { now: number; pose: TripPose } {
  let now = from;
  let pose = c.update(now, e);
  while (!done(pose)) {
    now += FRAME;
    expect(now - from).toBeLessThan(LIMIT_MS);
    pose = c.update(now, e);
  }
  return { now, pose };
}

/** 覗いている最中（右の端）まで進めた controller と、その時刻 */
function peekingAt() {
  const c = new TripController(t0);
  const now = t0 + OUT_MS + WALK_MS + 1500;
  const p = run(c, t0, now, env);
  expect(p.state).toBe('peeking');
  return { c, now };
}

/** 覗き終わって歩いて帰り、家に着いた最初のフレームまで進める（controller・着いた時刻） */
function selfReturnedAt(e: TripEnv) {
  const c = new TripController(t0);
  let sawWalkHome = false;
  const { now } = advanceUntil(c, e, t0, (p) => {
    sawWalkHome ||= p.state === 'walkHome';
    return sawWalkHome && p.state === 'home';
  });
  return { c, arrived: now };
}

describe('TripController', () => {
  it('キャンバスが 96px（dpr 1.25）なら、左の外へ出きり、覗くときは 60px（5/8）を出す', () => {
    const e: TripEnv = { ...leftEnv, size: 96 };
    const c = new TripController(t0);
    const exit = advanceUntil(c, e, t0, (p) => p.state === 'exit');
    // キャンバスの右端（家 20 + ずれ + 96）が画面の左端より左
    expect(20 + exit.pose.x + 96).toBeLessThanOrEqual(0);
    const peek = advanceUntil(c, e, exit.now, (p) => p.state === 'peeking');
    expect(20 + peek.pose.x + 96).toBe(60);
  });

  it('最後の操作から 10 秒たつまでは家にいる', () => {
    const c = new TripController(t0);
    expect(run(c, t0, t0 + OUT_MS - 1, env)).toMatchObject({
      state: 'home',
      x: 0,
      y: 0,
      facing: null,
    });
  });

  it('10 秒で、右の端が近ければ右へ歩いて出かけ、にこにこと音符', () => {
    const c = new TripController(t0);
    const p = run(c, t0, t0 + OUT_MS + 1000, env);
    expect(p).toMatchObject({
      state: 'walkOut',
      facing: 2,
      walking: true,
      face: 'smile',
      mark: 'note',
    });
    expect(p.x).toBeGreaterThanOrEqual(56);
    expect(p.x).toBeLessThanOrEqual(64);
    expect(p.x % 2).toBe(0);
  });

  it('右の外へ出て、右の端からキャンバスの 5/8 だけ覗き、3.5 秒で引っ込んで家へ歩いて帰る', () => {
    const c = new TripController(t0);
    let p = run(c, t0, t0 + OUT_MS + WALK_MS + 1500, env);
    expect(p).toMatchObject({
      state: 'peeking',
      x: 1280 - 50 - 1180,
      y: 80,
      facing: -2,
      lookAround: true,
    });
    p = run(c, t0 + OUT_MS + WALK_MS + 1500, t0 + OUT_MS + WALK_MS + 1500 + 3500 + 1000, env);
    expect(p).toMatchObject({ state: 'walkHome', facing: -2, y: 0 });
  });

  it('家が画面の中心より左なら左へ、右なら右へ（近いほうの端へ）出かける', () => {
    const left = new TripController(t0);
    const p = run(left, t0, t0 + OUT_MS + 1000, leftEnv);
    expect(p).toMatchObject({ state: 'walkOut', facing: -2 });
    expect(p.x).toBeLessThan(0);
    const right = new TripController(t0);
    const q = run(right, t0, t0 + OUT_MS + 1000, env);
    expect(q).toMatchObject({ state: 'walkOut', facing: 2 });
    expect(q.x).toBeGreaterThan(0);
  });

  it('キャンバスの中心がちょうど画面の中心なら右へ出かける', () => {
    const center = { ...env, home: { x: 640 - 40, y: 20 } };
    const c = new TripController(t0);
    expect(run(c, t0, t0 + OUT_MS + 1000, center)).toMatchObject({ state: 'walkOut', facing: 2 });
  });

  it('左の端から出たら、キャンバスの 5/8 だけ出して右を向いて覗く', () => {
    const e = { ...leftEnv, home: { x: 20, y: 300 } };
    const c = new TripController(t0);
    const p = run(c, t0, t0 + OUT_MS + WALK_MS + 1500, e);
    expect(p).toMatchObject({ state: 'peeking', facing: 2, y: 80 });
    expect(e.home.x + p.x).toBe(-(80 - 50)); // キャンバスの左端が −30px（50px が見える）
    expect(p.x).toBe(-50);
  });

  it('上に 80px の余地が無いときは、画面に収まる一番上で覗く', () => {
    const e = { ...env, home: { x: 1180, y: 800 - 80 - 30 } }; // 上に 30px
    const c = new TripController(t0);
    const p = run(c, t0, t0 + OUT_MS + WALK_MS + 1500, e);
    expect(p).toMatchObject({ state: 'peeking', y: 30 });
  });

  it('上の余地が奇数でも、収まる一番上の 1 ドット（2 の倍数）に切り捨てて覗く', () => {
    const e = { ...env, viewportH: 801, home: { x: 1180, y: 690 } }; // 余地 801 − 80 − 690 = 31
    const c = new TripController(t0);
    const p = run(c, t0, t0 + OUT_MS + WALK_MS + 1500, e);
    expect(p).toMatchObject({ state: 'peeking', y: 30 });
  });

  it.each([
    ['短い距離（右）', env, 'sleepAtT0'],
    ['長い距離（左）', wideEnv, 'sleepAtArrived'],
  ])(
    '覗き終わると家へ歩いて帰り、次の操作まで出かけず、最後の操作から 25 秒（着いてから 5 秒以上）で家で寝転ぶ: %s',
    (_name, e, kind) => {
      const { c, arrived } = selfReturnedAt(e);
      const sleepAt = Math.max(t0 + SLEEP_MS, arrived + SETTLE_MS);
      // 着いた時刻によって、25 秒が先か、着いてから 5 秒が先かが変わる
      if (kind === 'sleepAtT0') expect(sleepAt).toBe(t0 + SLEEP_MS);
      else expect(sleepAt).toBe(arrived + SETTLE_MS);
      // 着いてから OUT_MS を過ぎても出かけない
      run(c, arrived, arrived + OUT_MS + 1000, e, (p) => {
        expect(p.state).toBe('home');
      });
      expect(c.update(sleepAt - 1, e)).toMatchObject({ state: 'home', asleep: false });
      expect(c.update(sleepAt, e)).toMatchObject({
        state: 'home',
        asleep: true,
        lying: true,
        face: null,
        mark: null,
      });
      expect(c.update(arrived + 60_000, e).state).toBe('home');
    }
  );

  it('自分で帰ってきたあとでも、操作があれば普通の家に戻り、操作から 10 秒で出かける', () => {
    const { c, arrived } = selfReturnedAt(env);
    const now = arrived + 1000;
    c.activity(now, 500);
    expect(c.update(now, env)).toMatchObject({ state: 'home', asleep: false });
    expect(run(c, now, now + OUT_MS - 1, env).state).toBe('home');
    expect(run(c, now + OUT_MS - 1, now + OUT_MS + FRAME, env).state).toBe('walkOut');
  });

  it('眠っているときの操作で寝ぼけ、0.6 秒後に ? を出し、1.7 秒後に家へ戻る', () => {
    const reduced = { ...env, reduced: true };
    const c = new TripController(t0);
    const now = t0 + SLEEP_MS + 1000;
    run(c, t0, now, reduced);
    c.activity(now, null);
    expect(c.update(now, reduced)).toMatchObject({
      state: 'wake',
      face: 'sleepy',
      mark: null,
      facing: 0,
      asleep: false,
    });
    expect(run(c, now, now + 700, reduced)).toMatchObject({ state: 'wake', mark: 'question' });
    expect(run(c, now + 700, now + 1800, reduced).state).toBe('home');
  });

  it('覗いているときにポインターが 180px 未満なら、びっくりして引っ込み、照れて帰る', () => {
    const { c, now } = peekingAt();
    c.activity(now, 179);
    expect(c.update(now, env)).toMatchObject({
      state: 'caught',
      face: 'surprise',
      mark: 'bang',
    });
    // 0.5 秒止まっている
    expect(run(c, now, now + 400, env)).toMatchObject({
      state: 'caught',
      x: 50,
    });
    // そのあと 3 倍の速さで外へ（50px ÷ 180px/秒 ≒ 0.28 秒）
    const p = run(c, now + 400, now + 1000, env);
    expect(p).toMatchObject({
      state: 'walkHome',
      face: 'shy',
      mark: 'sweat',
      y: 0,
    });
  });

  it.each([
    ['180px ちょうど', 180],
    ['ポインターが無い', null],
  ])('ポインターが %s ならウインクしてから帰る', (_name, distance) => {
    const { c, now } = peekingAt();
    c.activity(now, distance);
    expect(c.update(now, env)).toMatchObject({
      state: 'wink',
      face: 'wink',
      mark: null,
    });
    // 0.9 秒後に引っ込み始める
    expect(run(c, now, now + 1000, env).state).toBe('peekOut');
    // 外に着くと、家へ帰る
    const p = run(c, now + 1000, now + 2500, env);
    expect(p).toMatchObject({ state: 'walkHome', y: 0, face: 'shy' });
  });

  it('歩いて出かける途中の操作では、その場から家へ歩いて帰る', () => {
    const c = new TripController(t0);
    const out = run(c, t0, t0 + OUT_MS + 1000, env);
    expect(out.state).toBe('walkOut');
    c.activity(t0 + OUT_MS + 1000, 100);
    const back = c.update(t0 + OUT_MS + 1000, env);
    expect(back).toMatchObject({ state: 'walkHome', x: out.x, y: 0 });
  });

  it('左へ出かけているときも、操作でその場から家へ歩いて帰り、x は 0 より右へ行かない', () => {
    const c = new TripController(t0);
    const start = t0 + OUT_MS + 1000;
    const out = run(c, t0, start, leftEnv);
    expect(out.x).toBeLessThan(0);
    c.activity(start, 100);
    expect(c.update(start, leftEnv)).toMatchObject({ state: 'walkHome', x: out.x, facing: 2 });
    let maxX = Number.NEGATIVE_INFINITY;
    const p = run(c, start, start + 5000, leftEnv, (pose) => {
      maxX = Math.max(maxX, pose.x);
    });
    expect(maxX).toBeLessThanOrEqual(0);
    expect(p).toMatchObject({ state: 'home', x: 0, y: 0 });
  });

  it('家で眠っているときに起こされたら、帰らずに家にいる', () => {
    const reduced = { ...env, reduced: true };
    const c = new TripController(t0);
    const asleep = run(c, t0, t0 + SLEEP_MS + 1000, reduced);
    expect(asleep).toMatchObject({
      state: 'home',
      asleep: true,
      lying: false,
    });
    const now = t0 + SLEEP_MS + 1000;
    c.activity(now, 500);
    expect(c.update(now, reduced).state).toBe('wake');
    expect(run(c, now, now + 1000, reduced).state).toBe('wake');
    expect(run(c, now + 1000, now + 1800, reduced)).toMatchObject({
      state: 'home',
      x: 0,
      y: 0,
    });
  });

  it('動きを減らす設定では出かけず、途中で切り替わったら家に戻る', () => {
    const reduced = { ...env, reduced: true };
    const c = new TripController(t0);
    expect(run(c, t0, t0 + 60_000, reduced)).toMatchObject({
      state: 'home',
      x: 0,
      y: 0,
    });

    const c2 = new TripController(t0);
    const start = t0 + OUT_MS + 1000;
    expect(run(c2, t0, start, env).state).toBe('walkOut');
    expect(c2.update(start + FRAME, reduced)).toMatchObject({
      state: 'home',
      x: 0,
      y: 0,
    });
  });

  it.each([
    ['右', env, 1],
    ['左', leftEnv, -1],
  ])('%sへ出かけた帰り道は家で止まり、x は家を越えて反対側へ行かない', (_n, e, sign) => {
    const c = new TripController(t0);
    const start = t0 + OUT_MS + 1000;
    run(c, t0, start, e);
    c.activity(start, 500);
    let wrongSide = 0;
    const p = run(c, start, start + 5000, e, (pose) => {
      wrongSide = Math.min(wrongSide, pose.x * sign);
    });
    expect(wrongSide).toBeGreaterThanOrEqual(0);
    expect(p).toMatchObject({ state: 'home', x: 0, y: 0 });
  });

  it('操作で途中から帰ってきたときは、着いてから 10 秒で出かけられる', () => {
    const c = new TripController(t0);
    // 歩いて出かけている途中で操作して、家へ帰る。帰るのに 10 秒以上かかり、最後の操作は着いたときには 10 秒より前になる
    const start = t0 + OUT_MS + 20_000;
    const out = run(c, t0, start, wideEnv);
    expect(out.x).toBeLessThan(-600);
    c.activity(start, 500);
    let arrivedAt = Number.NaN;
    for (let t = start; t < start + 30_000; t += FRAME) {
      if (c.update(t, wideEnv).state === 'home') {
        arrivedAt = t;
        break;
      }
    }
    expect(arrivedAt).toBeGreaterThan(start + OUT_MS);
    expect(c.update(arrivedAt + OUT_MS - 100, wideEnv).state).toBe('home');
    expect(run(c, arrivedAt + OUT_MS - 100, arrivedAt + OUT_MS + 100, wideEnv).state).toBe(
      'walkOut'
    );
  });

  it('出かけているときに画面の幅が狭くなっても、x は右の外（viewportW − home.x）を越えない', () => {
    const { c, now } = peekingAt();
    const narrow: TripEnv = { ...env, viewportW: 1220, size: 60 };
    const p = c.update(now + FRAME, narrow);
    // 外まで 1220 - 1180 = 40、覗く位置は 40 - 38 = 2
    expect(p).toMatchObject({ state: 'peeking', x: 2 });

    // 歩いて出かける途中でも、右の外（W − home.x）を越えない
    const c2 = new TripController(t0);
    run(c2, t0, t0 + OUT_MS + 800, env);
    const q = c2.update(t0 + OUT_MS + 800 + FRAME, { ...env, viewportW: 1200 });
    expect(q.x).toBeLessThanOrEqual(1200 - 1180);
  });

  it('左へ出かけている途中で家の位置が変わっても、x は左の外（−(home.x + size)）を越えない', () => {
    const c = new TripController(t0);
    const start = t0 + OUT_MS + 15_000;
    const out = run(c, t0, start, wideEnv);
    expect(out.x).toBeLessThan(-600);
    const moved = { ...wideEnv, home: { x: 100, y: 20 } };
    const p = c.update(start + FRAME, moved);
    expect(p.x).toBeGreaterThanOrEqual(-(100 + 80));
  });

  it('操作が続くあいだは家から出ない', () => {
    const c = new TripController(t0);
    for (let s = 0; s <= 60; s += 1) {
      const now = t0 + s * 1000;
      c.activity(now, 500);
      expect(run(c, now, now + 999, env).state).toBe('home');
    }
  });

  it.each([
    ['ポインターが無い（wink）', null, 'wink'],
    ['ポインターが近い（caught）', 100, 'caught'],
  ])('覗き始めの途中で操作されても、%s で x は元の側へ飛ばない', (_n, distance, expected) => {
    const c = new TripController(t0);
    // peekIn の途中（外 100 から覗く位置 50 へ向かう）まで進める
    const started = advanceUntil(c, env, t0, (p) => p.state === 'peekIn');
    const now = started.now + FRAME * 4;
    const pose = c.update(now, env);
    expect(pose.state).toBe('peekIn');
    expect(pose.x).toBeGreaterThan(50);
    c.activity(now, distance);
    const next = c.update(now + FRAME, env);
    expect(next.state).toBe(expected);
    expect(next.x).toBeGreaterThanOrEqual(pose.x);
  });
  it.each([
    ['右 80px', env, 50],
    ['右 60px', { ...env, viewportW: 390, size: 60, home: { x: 310, y: 20 } }, 42],
    ['左 80px', leftEnv, -50],
  ] as const)(
    '%s: 覗き始めは行き過ぎず、最初の peeking のフレームから覗く位置ちょうどにいる',
    (_n, e, peekX) => {
      const c = new TripController(t0);
      let minPeekIn = Number.POSITIVE_INFINITY;
      const { now, pose } = advanceUntil(c, e, t0, (p) => {
        if (p.state === 'peekIn') minPeekIn = Math.min(minPeekIn, Math.abs(p.x));
        return p.state === 'peeking';
      });
      expect(minPeekIn).toBeGreaterThanOrEqual(Math.abs(peekX));
      expect(pose.x).toBe(peekX);
      // 覗いているところを見つかっても、その位置から動き始める
      c.activity(now, 0);
      expect(c.update(now + FRAME, e)).toMatchObject({ state: 'caught', x: peekX });
    }
  );
});

describe('TripController（間が空いた update）', () => {
  it('タブが隠れて update が止まっていても、戻ったときに瞬間移動しない（1 回に進むのは 250ms 分の約 15px まで）', () => {
    const c = new TripController(t0);
    const { now, pose: walking } = advanceUntil(c, wideEnv, t0, (p) => p.state === 'walkOut');

    const after = c.update(now + 10_000, wideEnv);

    expect(after.state).toBe('walkOut');
    expect(Math.abs(after.x - walking.x)).toBeLessThan(20);
  });
});

describe('TripController（404 の迷子）', () => {
  it('lost で始めると、家で ? を出してきょろきょろし、LOST_MS で家に戻る', () => {
    const c = new TripController(t0, { lost: true });
    expect(c.update(t0, env)).toMatchObject({
      state: 'lost',
      x: 0,
      y: 0,
      facing: null,
      walking: false,
      face: null,
      mark: 'question',
      lookAround: true,
    });
    expect(run(c, t0, t0 + LOST_MS - 1, env).state).toBe('lost');
    expect(c.update(t0 + LOST_MS + FRAME, env)).toMatchObject({
      state: 'home',
      mark: null,
      lookAround: false,
    });
  });

  it('迷子のあいだに操作されても、見回し終わるまで続ける', () => {
    const c = new TripController(t0, { lost: true });
    c.update(t0, env);
    c.activity(t0 + 1000, 50);
    expect(c.update(t0 + 1000 + FRAME, env).state).toBe('lost');
  });

  it('家に戻ってから OUT_MS で出かける（迷子のあいだは数えない）', () => {
    const c = new TripController(t0, { lost: true });
    run(c, t0, t0 + LOST_MS + FRAME, env);
    expect(run(c, t0 + LOST_MS + FRAME, t0 + LOST_MS + OUT_MS - FRAME, env).state).toBe('home');
    expect(
      run(c, t0 + LOST_MS + OUT_MS - FRAME, t0 + LOST_MS + OUT_MS + 2 * FRAME, env).state
    ).toBe('walkOut');
  });

  it('動きを減らす設定では、? は出すが見回さない', () => {
    const c = new TripController(t0, { lost: true });
    expect(c.update(t0, { ...env, reduced: true })).toMatchObject({
      state: 'lost',
      mark: 'question',
      lookAround: false,
    });
  });
});

describe('TripController（つままれる・置かれる）', () => {
  const held = {
    state: 'held',
    x: 0,
    y: 0,
    facing: 0,
    walking: true,
    // ジタバタする（足を歩くときより速く動かす）
    struggling: true,
    face: 'surprise',
    mark: null,
    asleep: false,
    lying: false,
  };

  it('つままれているときだけジタバタし、歩いて帰るときはしない', () => {
    const { c, now } = peekingAt();
    c.activity(now, null);
    const walkHome = advanceUntil(c, env, now, (p) => p.state === 'walkHome').pose;
    expect(walkHome).toMatchObject({ walking: true, struggling: false });
  });

  it('右の端で覗いている状態からつまむと、held でずれが 0 になる', () => {
    const { c, now } = peekingAt();
    expect(c.update(now, env).x).not.toBe(0);
    c.hold(now);
    expect(c.update(now + FRAME, env)).toMatchObject(held);
  });

  it('左の端で覗いている状態（x が負）からつまんでも、ずれは 0（-0 でもない）', () => {
    const c = new TripController(t0);
    const { now, pose } = advanceUntil(c, leftEnv, t0, (p) => p.state === 'peeking');
    expect(pose.x).toBeLessThan(0);
    c.hold(now);
    const p = c.update(now + FRAME, leftEnv);
    expect(p).toMatchObject(held);
    expect(Object.is(p.x, 0)).toBe(true);
  });

  it('寝転んでいる状態からつまむと、lying・asleep が false になる', () => {
    const c = new TripController(t0);
    const asleep = run(c, t0, t0 + SLEEP_MS + 1000, env);
    expect(asleep).toMatchObject({ asleep: true, lying: true });
    c.hold(t0 + SLEEP_MS + 1000);
    expect(c.update(t0 + SLEEP_MS + 1000 + FRAME, env)).toMatchObject(held);
  });

  it('歩いている途中からつまむと、held でずれが 0 になる', () => {
    const c = new TripController(t0);
    const { now } = advanceUntil(c, env, t0, (p) => p.state === 'walkOut' && p.x > 20);
    c.hold(now);
    expect(c.update(now + FRAME, env)).toMatchObject(held);
  });

  it('迷子・寝ぼけの途中からつまんでも held になる', () => {
    const lost = new TripController(t0, { lost: true });
    lost.update(t0, env);
    lost.hold(t0 + FRAME);
    expect(lost.update(t0 + 2 * FRAME, env)).toMatchObject(held);

    const c = new TripController(t0);
    run(c, t0, t0 + SLEEP_MS + 1000, env);
    c.activity(t0 + SLEEP_MS + 1000, null);
    expect(c.update(t0 + SLEEP_MS + 1000, env).state).toBe('wake');
    c.hold(t0 + SLEEP_MS + 1000 + FRAME);
    expect(c.update(t0 + SLEEP_MS + 1000 + 2 * FRAME, env)).toMatchObject(held);
  });

  it('held 中は activity でも時間経過でも状態が変わらない', () => {
    const c = new TripController(t0);
    c.hold(t0);
    c.activity(t0 + 1000, 10);
    expect(c.update(t0 + 1000, env)).toMatchObject(held);
    expect(run(c, t0 + 1000, t0 + OUT_MS + SLEEP_MS + 60_000, env)).toMatchObject(held);
  });

  it('動きを減らす設定でも held を家に戻さない', () => {
    const c = new TripController(t0);
    c.hold(t0);
    expect(run(c, t0, t0 + 5000, { ...env, reduced: true })).toMatchObject(held);
  });

  it('place のあと、OUT_MS − 1 までは home で、OUT_MS で walkOut になる', () => {
    const c = new TripController(t0);
    c.hold(t0);
    const placeAt = t0 + 30_000;
    run(c, t0, placeAt, env);
    c.place(placeAt);
    expect(c.update(placeAt, env)).toMatchObject({ state: 'home', x: 0, y: 0, asleep: false });
    expect(c.update(placeAt + OUT_MS - 1, env).state).toBe('home');
    expect(c.update(placeAt + OUT_MS, env).state).toBe('walkOut');
  });

  it('place から SLEEP_MS で眠る', () => {
    const c = new TripController(t0);
    c.hold(t0);
    c.place(t0 + 1000);
    expect(c.update(t0 + 1000 + SLEEP_MS - 1, { ...env, reduced: true }).asleep).toBe(false);
    expect(c.update(t0 + 1000 + SLEEP_MS, { ...env, reduced: true }).asleep).toBe(true);
  });

  it('自分で帰ってきたあと（selfReturned）につまんで置くと、また出かける', () => {
    const { c, arrived } = selfReturnedAt(env);
    c.hold(arrived + FRAME);
    const placeAt = arrived + 2 * FRAME;
    c.place(placeAt);
    expect(c.update(placeAt + OUT_MS, env).state).toBe('walkOut');
  });
});

describe('TripController（投げられる・目を回す）', () => {
  const thrown = {
    state: 'thrown',
    x: 0,
    y: 0,
    facing: 0,
    walking: false,
    face: 'surprise',
    mark: null,
    asleep: false,
    lying: false,
  };
  const dizzy = { ...thrown, state: 'dizzy', face: 'dizzy' };

  it('つままれている状態から throw すると thrown になり、ずれは 0', () => {
    const c = new TripController(t0);
    c.hold(t0);
    c.throw(t0 + 100);
    expect(c.update(t0 + 100 + FRAME, env)).toMatchObject(thrown);
  });

  it('thrown 中は activity でも時間経過でも動きを減らす設定でも状態が変わらない', () => {
    const c = new TripController(t0);
    c.throw(t0);
    c.activity(t0 + 500, 10);
    expect(run(c, t0, t0 + OUT_MS + SLEEP_MS + 60_000, env)).toMatchObject(thrown);
    expect(run(c, t0, t0 + 5000, { ...env, reduced: true })).toMatchObject(thrown);
  });

  it('place(dizzy) は DIZZY_MS のあいだ dizzy で、そのあと home', () => {
    const c = new TripController(t0);
    c.throw(t0);
    const placeAt = t0 + 3000;
    c.place(placeAt, { dizzy: true });
    expect(c.update(placeAt, env)).toMatchObject(dizzy);
    expect(c.update(placeAt + DIZZY_MS - 1, env)).toMatchObject(dizzy);
    expect(c.update(placeAt + DIZZY_MS, env)).toMatchObject({ state: 'home', face: null });
  });

  it('dizzy 中の activity では状態が変わらない', () => {
    const c = new TripController(t0);
    c.place(t0, { dizzy: true });
    c.activity(t0 + 500, 10);
    expect(c.update(t0 + 600, env)).toMatchObject(dizzy);
    c.activity(t0 + 700, null);
    expect(c.update(t0 + 800, env)).toMatchObject(dizzy);
  });

  it('動きを減らす設定でも dizzy を家に戻さない', () => {
    const c = new TripController(t0);
    c.place(t0, { dizzy: true });
    expect(c.update(t0 + 500, { ...env, reduced: true })).toMatchObject(dizzy);
  });

  it('dizzy のあと、home に入った時刻から OUT_MS で出かけ、SLEEP_MS で眠る', () => {
    const c = new TripController(t0);
    c.place(t0, { dizzy: true });
    const homeAt = t0 + DIZZY_MS;
    run(c, t0, homeAt, env);
    expect(c.update(homeAt + OUT_MS - 1, env).state).toBe('home');
    expect(c.update(homeAt + OUT_MS, env).state).toBe('walkOut');
    const s = new TripController(t0);
    s.place(t0, { dizzy: true });
    run(s, t0, homeAt, { ...env, reduced: true });
    expect(s.update(homeAt + SLEEP_MS - 1, { ...env, reduced: true }).asleep).toBe(false);
    expect(s.update(homeAt + SLEEP_MS, { ...env, reduced: true }).asleep).toBe(true);
  });

  it('dizzy を指定しない place は今までどおり home に入る', () => {
    const c = new TripController(t0);
    c.place(t0);
    expect(c.update(t0, env).state).toBe('home');
  });
});

describe('TripController（スクロール中の足踏み）', () => {
  /** Mascot の handleScroll と同じ順（操作を伝えてからスクロールを伝える） */
  const scrollAt = (c: TripController, now: number) => {
    c.activity(now, null);
    c.scroll(now);
  };
  const reducedEnv: TripEnv = { ...env, reduced: true };

  it('家で起きているときにスクロールすると、SCROLL_WALK_MS のあいだその場で歩く姿になる', () => {
    const c = new TripController(t0);
    expect(c.update(t0, env)).toMatchObject({ state: 'home', walking: false });
    scrollAt(c, t0 + 1000);
    expect(c.update(t0 + 1000, env)).toMatchObject({ state: 'home', walking: true, x: 0, y: 0 });
    expect(c.update(t0 + 1000 + SCROLL_WALK_MS - 1, env)).toMatchObject({ walking: true });
    expect(c.update(t0 + 1000 + SCROLL_WALK_MS, env)).toMatchObject({
      state: 'home',
      walking: false,
    });
  });

  it('スクロールし続けると歩き続け、止めると立ち止まる', () => {
    const c = new TripController(t0);
    for (let t = t0; t <= t0 + 2000; t += 100) {
      scrollAt(c, t);
      expect(c.update(t + FRAME, env).walking).toBe(true);
    }
    expect(c.update(t0 + 2000 + SCROLL_WALK_MS, env).walking).toBe(false);
  });

  it('スクロールで出かける時刻は、ほかの操作と同じだけ延びる', () => {
    const c = new TripController(t0);
    scrollAt(c, t0 + 5000);
    expect(run(c, t0, t0 + 5000 + OUT_MS - FRAME, env).state).toBe('home');
    expect(c.update(t0 + 5000 + OUT_MS, env).state).toBe('walkOut');
  });

  it('眠っているときのスクロールは寝ぼけになり、足踏みしない', () => {
    const c = new TripController(t0);
    const asleepAt = t0 + SLEEP_MS;
    expect(c.update(asleepAt, reducedEnv)).toMatchObject({ asleep: true });
    scrollAt(c, asleepAt);
    expect(c.update(asleepAt + FRAME, env)).toMatchObject({ state: 'wake', walking: false });
  });

  it('眠っているときは、スクロールだけを伝えても足踏みしない', () => {
    const c = new TripController(t0);
    const asleepAt = t0 + SLEEP_MS;
    // 動きを減らす設定にして、出かけずに家で眠らせる
    expect(c.update(asleepAt, reducedEnv)).toMatchObject({ asleep: true });
    c.scroll(asleepAt);
    expect(c.update(asleepAt + FRAME, env)).toMatchObject({ asleep: true, walking: false });
  });

  it('動きを減らす設定では足踏みしない', () => {
    const c = new TripController(t0);
    scrollAt(c, t0 + 1000);
    expect(c.update(t0 + 1000, reducedEnv)).toMatchObject({ state: 'home', walking: false });
  });

  it('覗いているときのスクロールは、今までどおりウインクにする（足踏みしない）', () => {
    const { c, now } = peekingAt();
    scrollAt(c, now);
    expect(c.update(now + FRAME, env)).toMatchObject({ state: 'wink', walking: false });
  });

  it('つままれている・滑っているあいだのスクロールでは、置いた直後に足踏みしない', () => {
    const c = new TripController(t0);
    c.hold(t0);
    c.scroll(t0 + 100);
    c.place(t0 + 150);
    expect(c.update(t0 + 150, env)).toMatchObject({ state: 'home', walking: false });

    c.throw(t0 + 200);
    c.scroll(t0 + 250);
    c.place(t0 + 300);
    expect(c.update(t0 + 300, env)).toMatchObject({ state: 'home', walking: false });
  });
});

describe('TripController（話す）', () => {
  /** 話しているときの姿（家にいて、ポインターの方を向き、記号を出さない） */
  const talking = {
    state: 'talk',
    x: 0,
    y: 0,
    facing: null,
    walking: false,
    face: null,
    mark: null,
    asleep: false,
    lying: false,
    lookAround: false,
  };

  it('家で起きているときは isHome で、talk ですぐ話す姿になる', () => {
    const c = new TripController(t0);
    c.update(t0, env);
    expect(c.isHome()).toBe(true);

    expect(c.talk(t0 + 1000)).toBe(true);

    expect(c.update(t0 + 1000, env)).toMatchObject(talking);
    expect(c.isHome()).toBe(false);
    // もう話しているときも true（チャット欄を開いたままにする）
    expect(c.talk(t0 + 2000)).toBe(true);
  });

  it('眠っているときにタップされると（pointerdown の操作で寝ぼけてから）、寝ぼけをやめてすぐ話す', () => {
    const c = new TripController(t0);
    const now = t0 + SLEEP_MS + 1000;
    expect(run(c, t0, now, env)).toMatchObject({ asleep: true, lying: true });
    // 体を押した pointerdown は window にも届き、操作として先に伝わる
    c.activity(now, 0);
    expect(c.isHome()).toBe(true);

    c.talk(now + 100);

    expect(c.update(now + 100, env)).toMatchObject(talking);
  });

  it('話しているあいだは、操作があっても出かけず眠らず、動きを減らす設定でも家に戻さない', () => {
    const c = new TripController(t0);
    c.talk(t0);
    c.activity(t0 + 1000, 10);
    c.scroll(t0 + 1000);
    const later = t0 + OUT_MS + SLEEP_MS + 60_000;
    expect(run(c, t0, later, env)).toMatchObject(talking);
    expect(run(c, later, later + 30_000, { ...env, reduced: true })).toMatchObject(talking);
  });

  it('endTalk で家に入り、そこから OUT_MS で出かけ、SLEEP_MS で眠る', () => {
    const c = new TripController(t0);
    c.talk(t0);
    const endAt = t0 + 90_000;
    run(c, t0, endAt, env);

    c.endTalk(endAt);

    expect(c.update(endAt, env)).toMatchObject({ state: 'home', x: 0, asleep: false });
    expect(c.update(endAt + OUT_MS - 1, env).state).toBe('home');
    expect(c.update(endAt + OUT_MS, env).state).toBe('walkOut');

    const sleepy = new TripController(t0);
    sleepy.talk(t0);
    sleepy.endTalk(endAt);
    expect(sleepy.update(endAt + SLEEP_MS - 1, { ...env, reduced: true }).asleep).toBe(false);
    expect(sleepy.update(endAt + SLEEP_MS, { ...env, reduced: true }).asleep).toBe(true);
  });

  it('出かけているときに話しかけられると、家へ歩いて帰り、着いたら話す', () => {
    const c = new TripController(t0);
    const { now } = advanceUntil(c, env, t0, (p) => p.state === 'walkOut' && p.x > 20);
    expect(c.isHome()).toBe(false);

    expect(c.talk(now)).toBe(true);

    expect(c.update(now + FRAME, env).state).toBe('walkHome');
    const arrived = advanceUntil(c, env, now + FRAME, (p) => p.state !== 'walkHome');
    expect(arrived.pose).toMatchObject(talking);
  });

  it('覗いているときに話しかけられると、ウインクして引っ込んでから帰ってきて話す', () => {
    const { c, now } = peekingAt();

    c.talk(now);

    expect(c.update(now, env).state).toBe('wink');
    const arrived = advanceUntil(c, env, now, (p) => p.state === 'talk' || p.state === 'home');
    expect(arrived.pose).toMatchObject(talking);
  });

  it('帰る途中で endTalk されたら、着いても話さずに家に入る', () => {
    const c = new TripController(t0);
    const { now } = advanceUntil(c, env, t0, (p) => p.state === 'walkOut' && p.x > 20);
    c.talk(now);
    c.endTalk(now + FRAME);

    const arrived = advanceUntil(c, env, now + FRAME, (p) => p.state !== 'walkHome');
    expect(arrived.pose.state).toBe('home');
  });

  it('つままれている・滑っているあいだは話さない。話しているときにつままれたら held になり、endTalk では変わらない', () => {
    const c = new TripController(t0);
    c.hold(t0);
    expect(c.talk(t0 + 100)).toBe(false);
    expect(c.update(t0 + 100, env).state).toBe('held');
    c.throw(t0 + 200);
    expect(c.talk(t0 + 300)).toBe(false);
    expect(c.update(t0 + 300, env).state).toBe('thrown');

    const d = new TripController(t0);
    d.talk(t0);
    d.hold(t0 + 100);
    d.endTalk(t0 + 200);
    expect(d.update(t0 + 200, env).state).toBe('held');
    // 置いたあとも話さない（ドラッグで閉じた）
    d.place(t0 + 300);
    expect(d.update(t0 + 300, env).state).toBe('home');
  });

  it('404 の迷子のときに話しかけられると、見回し終わる（LOST_MS）まで続け、そのあと話す', () => {
    const c = new TripController(t0, { lost: true });
    c.update(t0, env);

    expect(c.talk(t0 + 1000)).toBe(true);

    expect(c.update(t0 + 1000 + FRAME, env).state).toBe('lost');
    expect(run(c, t0 + 1000 + FRAME, t0 + LOST_MS - 1, env).state).toBe('lost');
    expect(run(c, t0 + LOST_MS - 1, t0 + LOST_MS + FRAME, env)).toMatchObject(talking);
  });

  it('目を回しているときに話しかけられると、DIZZY_MS まで目を回してから話す', () => {
    const c = new TripController(t0);
    c.place(t0, { dizzy: true });

    expect(c.talk(t0 + 500)).toBe(true);

    expect(c.update(t0 + 500, env).state).toBe('dizzy');
    expect(c.update(t0 + DIZZY_MS - 1, env).state).toBe('dizzy');
    expect(c.update(t0 + DIZZY_MS, env)).toMatchObject(talking);
  });

  it('出かけている途中で話しかけられ、動きを減らす設定になったら、家に戻してすぐ話す', () => {
    const c = new TripController(t0);
    const { now } = advanceUntil(c, env, t0, (p) => p.state === 'walkOut' && p.x > 20);

    c.talk(now);

    expect(c.update(now + FRAME, { ...env, reduced: true })).toMatchObject(talking);
  });

  it('帰る途中につままれて置かれたら、話さずに家に入る', () => {
    const c = new TripController(t0);
    const { now } = advanceUntil(c, env, t0, (p) => p.state === 'walkOut' && p.x > 20);
    c.talk(now);
    c.hold(now + FRAME);
    c.place(now + FRAME + FRAME);

    expect(c.update(now + FRAME + FRAME, env).state).toBe('home');
  });
});
