import { describe, expect, it } from 'vitest';
import {
  LOST_MS,
  OUT_MS,
  SETTLE_MS,
  SLEEP_MS,
  TripController,
  type TripEnv,
  type TripPose,
} from '@/src/features/mascot/libs/trip';

const t0 = 1000;
const FRAME = 1000 / 15;
const env: TripEnv = {
  viewportW: 1280,
  viewportH: 800,
  size: 80,
  reduced: false,
  home: { x: 20, y: 20 },
};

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

/** 覗いている最中（右の端）まで進めた controller と、その時刻 */
function peekingAt() {
  const c = new TripController(t0);
  const now = t0 + OUT_MS + ((1280 - 20) / 60) * 1000 + 1500;
  const p = run(c, t0, now, env);
  expect(p.state).toBe('peeking');
  return { c, now };
}

/** 覗き終わって歩いて帰り、家に着いた最初のフレームまで進める（controller・着いた時刻・その姿） */
function selfReturnedAt() {
  const c = new TripController(t0);
  let now = t0;
  let pose = c.update(now, env);
  let sawWalkHome = false;
  while (!(sawWalkHome && pose.state === 'home')) {
    now += FRAME;
    pose = c.update(now, env);
    sawWalkHome ||= pose.state === 'walkHome';
  }
  return { c, arrived: now, pose };
}

describe('TripController', () => {
  it('最後の操作から 10 秒たつまでは家にいる', () => {
    const c = new TripController(t0);
    expect(run(c, t0, t0 + OUT_MS - 1, env)).toMatchObject({
      state: 'home',
      x: 0,
      y: 0,
      facing: null,
    });
  });

  it('10 秒で右へ歩いて出かけ、にこにこと音符', () => {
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
    const walk = ((1280 - 20) / 60) * 1000;
    let p = run(c, t0, t0 + OUT_MS + walk + 1500, env);
    expect(p).toMatchObject({
      state: 'peeking',
      x: 1280 - 50 - 20,
      y: 80,
      facing: -2,
      lookAround: true,
    });
    p = run(c, t0 + OUT_MS + walk + 1500, t0 + OUT_MS + walk + 1500 + 3500 + 2000, env);
    expect(p).toMatchObject({ state: 'walkHome', facing: -2, y: 0 });
  });

  it('家が画面の中心より左なら右へ、右なら左へ出かける', () => {
    const right = new TripController(t0);
    expect(run(right, t0, t0 + OUT_MS + 1000, env)).toMatchObject({ state: 'walkOut', facing: 2 });
    const leftEnv = { ...env, home: { x: 1100, y: 20 } };
    const left = new TripController(t0);
    const p = run(left, t0, t0 + OUT_MS + 1000, leftEnv);
    expect(p).toMatchObject({ state: 'walkOut', facing: -2 });
    expect(p.x).toBeLessThan(0);
  });

  it('左の端から出たら、キャンバスの 5/8 だけ出して右を向いて覗く', () => {
    const e = { ...env, home: { x: 1100, y: 300 } };
    const c = new TripController(t0);
    const p = run(c, t0, t0 + OUT_MS + ((1100 + 80) / 60) * 1000 + 1500, e);
    expect(p).toMatchObject({ state: 'peeking', facing: 2, y: 80 });
    expect(e.home.x + p.x).toBe(-(80 - 50)); // キャンバスの左端が −30px（50px が見える）
  });

  it('上に 80px の余地が無いときは、画面に収まる一番上で覗く', () => {
    const e = { ...env, home: { x: 20, y: 800 - 80 - 30 } }; // 上に 30px
    const c = new TripController(t0);
    const p = run(c, t0, t0 + OUT_MS + ((1280 - 20) / 60) * 1000 + 1500, e);
    expect(p).toMatchObject({ state: 'peeking', y: 30 });
  });

  it('覗き終わると家へ歩いて帰り、次の操作まで出かけず、最後の操作から 25 秒（着いてから 5 秒以上）で家で寝転ぶ', () => {
    const { c, arrived, pose } = selfReturnedAt();
    // 25 秒をとうに過ぎているが、着いた瞬間には寝転ばない
    expect(arrived - t0).toBeGreaterThan(SLEEP_MS);
    expect(pose).toMatchObject({ asleep: false, lying: false });
    // 着いてから OUT_MS を過ぎても出かけない
    run(c, arrived, arrived + OUT_MS + 1000, env, (p) => {
      expect(p.state).toBe('home');
    });
    expect(c.update(arrived + SETTLE_MS - 1, env)).toMatchObject({ state: 'home', asleep: false });
    expect(c.update(arrived + SETTLE_MS, env)).toMatchObject({
      state: 'home',
      asleep: true,
      lying: true,
      face: null,
      mark: null,
    });
    expect(c.update(arrived + 60_000, env).state).toBe('home');
  });

  it('自分で帰ってきたあとでも、操作があれば普通の家に戻り、操作から 10 秒で出かける', () => {
    const { c, arrived } = selfReturnedAt();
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
      x: 1280 - 50 - 20,
    });
    // そのあと 3 倍の速さで右の外へ（50px ÷ 180px/秒 ≒ 0.28 秒）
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
    const out = run(c, t0, t0 + OUT_MS + 2000, env);
    expect(out.state).toBe('walkOut');
    c.activity(t0 + OUT_MS + 2000, 100);
    const back = c.update(t0 + OUT_MS + 2000, env);
    expect(back).toMatchObject({ state: 'walkHome', x: out.x, y: 0 });
  });

  it('左へ出かけているときも、操作でその場から家へ歩いて帰り、x は 0 より右へ行かない', () => {
    const leftEnv = { ...env, home: { x: 1100, y: 20 } };
    const c = new TripController(t0);
    const start = t0 + OUT_MS + 2000;
    const out = run(c, t0, start, leftEnv);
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
    const start = t0 + OUT_MS + 2000;
    expect(run(c2, t0, start, env).state).toBe('walkOut');
    expect(c2.update(start + FRAME, reduced)).toMatchObject({
      state: 'home',
      x: 0,
      y: 0,
    });
  });

  it('帰り道は家で止まり、x は 0 より左に行かない', () => {
    const c = new TripController(t0);
    const start = t0 + OUT_MS + 3000;
    run(c, t0, start, env);
    c.activity(start, 500);
    let minX = Number.POSITIVE_INFINITY;
    const p = run(c, start, start + 5000, env, (pose) => {
      minX = Math.min(minX, pose.x);
    });
    expect(minX).toBeGreaterThanOrEqual(0);
    expect(p).toMatchObject({ state: 'home', x: 0, y: 0 });
  });

  it('操作で途中から帰ってきたときは、着いてから 10 秒で出かけられる', () => {
    const c = new TripController(t0);
    // 歩いて出かけている途中で操作して、家へ帰る。帰るのに 10 秒以上かかり、最後の操作は着いたときには 10 秒より前になる
    const start = t0 + OUT_MS + 20_000;
    const out = run(c, t0, start, env);
    expect(out.x).toBeGreaterThan(600);
    c.activity(start, 500);
    let arrivedAt = Number.NaN;
    for (let t = start; t < start + 30_000; t += FRAME) {
      if (c.update(t, env).state === 'home') {
        arrivedAt = t;
        break;
      }
    }
    expect(arrivedAt).toBeGreaterThan(start + OUT_MS);
    expect(c.update(arrivedAt + OUT_MS - 100, env).state).toBe('home');
    expect(run(c, arrivedAt + OUT_MS - 100, arrivedAt + OUT_MS + 100, env).state).toBe('walkOut');
  });

  it('出かけているときに画面の幅が狭くなっても、x は画面の右の外を越えない', () => {
    const { c, now } = peekingAt();
    const narrow: TripEnv = { ...env, viewportW: 375, size: 60 };
    const p = c.update(now + FRAME, narrow);
    // 375 - 38 - 20 = 317 を 1 ドット（2px）に丸めた値
    expect(p).toMatchObject({ state: 'peeking', x: 318 });

    // 歩いて出かける途中でも、右の外（W − home.x）を越えない
    const c2 = new TripController(t0);
    run(c2, t0, t0 + OUT_MS + 15_000, env);
    const q = c2.update(t0 + OUT_MS + 15_000 + FRAME, narrow);
    expect(q.x).toBeLessThanOrEqual(375 - 20);
  });

  it('左へ出かけている途中で家の位置が変わっても、x は左の外（−(home.x + size)）を越えない', () => {
    const leftEnv = { ...env, home: { x: 1100, y: 20 } };
    const c = new TripController(t0);
    const start = t0 + OUT_MS + 15_000;
    const out = run(c, t0, start, leftEnv);
    expect(out.x).toBeLessThan(-600);
    const moved = { ...leftEnv, home: { x: 100, y: 20 } };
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
  ])('覗き始めの途中で操作されても、%s で x は左へ飛ばない', (_n, distance, expected) => {
    const c = new TripController(t0);
    // peekIn の途中（右の外 1260 から覗く位置 1210 へ向かう）まで進める
    let now = t0;
    let pose = c.update(now, env);
    while (pose.state !== 'peekIn') {
      now += FRAME;
      pose = c.update(now, env);
    }
    now += FRAME * 4;
    pose = c.update(now, env);
    expect(pose.state).toBe('peekIn');
    expect(pose.x).toBeGreaterThan(1210);
    c.activity(now, distance);
    const next = c.update(now + FRAME, env);
    expect(next.state).toBe(expected);
    expect(next.x).toBeGreaterThanOrEqual(pose.x);
  });
  it.each([
    ['80px', { ...env, viewportW: 1280, size: 80 }, 1280 - 50 - 20],
    ['60px', { ...env, viewportW: 390, size: 60 }, 390 - 38 - 20],
  ] as const)(
    '%s: 覗き始めは行き過ぎず、最初の peeking のフレームから覗く位置ちょうどにいる',
    (_n, e, peekX) => {
      const c = new TripController(t0);
      let now = t0;
      let pose = c.update(now, e);
      let minPeekIn = Number.POSITIVE_INFINITY;
      while (pose.state !== 'peeking') {
        now += FRAME;
        pose = c.update(now, e);
        if (pose.state === 'peekIn') minPeekIn = Math.min(minPeekIn, pose.x);
      }
      expect(minPeekIn).toBeGreaterThanOrEqual(peekX);
      expect(pose.x).toBe(peekX);
      // 覗いているところを見つかっても、その位置から動き始める
      c.activity(now, 0);
      expect(c.update(now + FRAME, e)).toMatchObject({ state: 'caught', x: peekX });
    }
  );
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
