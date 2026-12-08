import { describe, expect, it } from 'vitest';
import {
  LOST_MS,
  OUT_MS,
  SLEEP_MS,
  TripController,
  type TripEnv,
  type TripPose,
} from '@/src/features/mascot/libs/trip';

const t0 = 1000;
const FRAME = 1000 / 15;
const env: TripEnv = { viewportW: 1280, size: 80, reduced: false };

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

  it('右の外へ出て、右の端からキャンバスの 5/8 だけ覗き、3.5 秒で引っ込んで右下で休む', () => {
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
    p = run(c, t0 + OUT_MS + walk + 1500, t0 + OUT_MS + walk + 1500 + 3500 + 2000 + 20000, env);
    expect(p).toMatchObject({ state: 'rest', x: 1280 - 92 - 80 - 20, y: 0 });
  });

  it('最後の操作から 25 秒で眠り、右下では寝転ぶ', () => {
    const c = new TripController(t0);
    const p = run(c, t0, t0 + OUT_MS + 60_000, env);
    expect(p).toMatchObject({
      state: 'rest',
      asleep: true,
      lying: true,
      face: null,
      mark: null,
    });
  });

  it('右下に着く前に 25 秒になったら、着いてから眠る', () => {
    const wide = { ...env, viewportW: 2560 };
    const c = new TripController(t0);
    // 25 秒を越えた時点（歩き中）では眠らない
    const walking = run(c, t0, t0 + SLEEP_MS + 5000, wide);
    expect(walking).toMatchObject({ state: 'walkOut', asleep: false });
    const rested = run(c, t0 + SLEEP_MS + 5000, t0 + 120_000, wide);
    expect(rested).toMatchObject({
      state: 'rest',
      asleep: true,
      lying: true,
    });
  });

  it('長く歩いて帰っても、着いた瞬間には寝転ばず、着いてから OUT_MS 後に起きたまま出かける', () => {
    const wide = { ...env, viewportW: 1920 };
    const c = new TripController(t0);
    const restAt = t0 + 120_000;
    expect(run(c, t0, restAt, wide)).toMatchObject({ state: 'rest', asleep: true });
    // 寝ているところへ操作（寝ぼけてから家へ歩いて帰る。歩きは 25 秒を超える）
    c.activity(restAt, null);
    let now = restAt;
    let pose = c.update(now, wide);
    let wasLying = false;
    while (pose.state !== 'home') {
      now += FRAME;
      pose = c.update(now, wide);
      wasLying ||= pose.lying;
    }
    expect(now - restAt).toBeGreaterThan(SLEEP_MS);
    expect(wasLying).toBe(false);
    const arrived = now;
    expect(pose).toMatchObject({ asleep: false, lying: false });
    // 着いてから OUT_MS までは家で起きている
    run(c, arrived, arrived + OUT_MS - 1, wide, (p) => {
      expect(p).toMatchObject({ state: 'home', asleep: false, lying: false });
    });
    expect(run(c, arrived + OUT_MS - 1, arrived + OUT_MS + FRAME, wide).state).toBe('walkOut');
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
    // 外に着くと、休憩ではなく家へ帰る
    const p = run(c, now + 1000, now + 2500, env);
    expect(p).toMatchObject({ state: 'walkHome', y: 0, face: 'shy' });
  });

  it('歩いて出かける途中・休憩中の操作では、その場から家へ歩いて帰る', () => {
    const c = new TripController(t0);
    const out = run(c, t0, t0 + OUT_MS + 2000, env);
    expect(out.state).toBe('walkOut');
    c.activity(t0 + OUT_MS + 2000, 100);
    const back = c.update(t0 + OUT_MS + 2000, env);
    expect(back).toMatchObject({ state: 'walkHome', x: out.x, y: 0 });
  });

  it('眠っているときの操作で寝ぼけ、0.6 秒後に ? を出し、1.7 秒後に帰り始める', () => {
    const c = new TripController(t0);
    const restAt = t0 + OUT_MS + 60_000;
    run(c, t0, restAt, env);
    c.activity(restAt, null);
    expect(c.update(restAt, env)).toMatchObject({
      state: 'wake',
      face: 'sleepy',
      mark: null,
      facing: 0,
      asleep: false,
    });
    expect(run(c, restAt, restAt + 700, env)).toMatchObject({
      state: 'wake',
      mark: 'question',
    });
    expect(run(c, restAt + 700, restAt + 1800, env).state).toBe('walkHome');
  });

  it('起きている休憩中の操作では、眠らずにその場から家へ歩いて帰る', () => {
    // 幅の狭い画面なら、25 秒より前に右下へ着く
    const small: TripEnv = { viewportW: 400, size: 60, reduced: false };
    const c = new TripController(t0);
    let now = t0;
    let pose = c.update(now, small);
    while (pose.state !== 'rest') {
      now += FRAME;
      pose = c.update(now, small);
    }
    expect(now - t0).toBeLessThan(SLEEP_MS);
    expect(pose).toMatchObject({ asleep: false, lying: false, facing: null });
    // 最後の操作（t0）から SLEEP_MS ちょうどで眠る
    expect(c.update(t0 + SLEEP_MS - 1, small).asleep).toBe(false);
    expect(c.update(t0 + SLEEP_MS, small)).toMatchObject({
      state: 'rest',
      asleep: true,
    });
    c.activity(now, 100);
    expect(c.update(now, small)).toMatchObject({
      state: 'walkHome',
      x: pose.x,
      y: 0,
    });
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

  it('家に帰り着いたら、着いてから 10 秒は出かけない', () => {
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
    const narrow: TripEnv = { viewportW: 375, size: 60, reduced: false };
    const p = c.update(now + FRAME, narrow);
    // 375 - 38 - 20 = 317 を 1 ドット（2px）に丸めた値
    expect(p).toMatchObject({ state: 'peeking', x: 318 });

    // 歩いて出かける途中でも、右の外（W - 20）を越えない
    const c2 = new TripController(t0);
    run(c2, t0, t0 + OUT_MS + 15_000, env);
    const q = c2.update(t0 + OUT_MS + 15_000 + FRAME, narrow);
    expect(q.x).toBeLessThanOrEqual(375 - 20);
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
    ['80px', { viewportW: 1280, size: 80, reduced: false }, 1280 - 50 - 20],
    ['60px', { viewportW: 390, size: 60, reduced: false }, 390 - 38 - 20],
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
    expect(run(c, t0 + LOST_MS + OUT_MS - FRAME, t0 + LOST_MS + OUT_MS + 2 * FRAME, env).state).toBe(
      'walkOut'
    );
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
