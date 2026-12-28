import type { DogGround } from './layout';
import type { TimeOfDay } from './timeOfDay';

type Facing = 'left' | 'right';

/** 犬の姿。x は体の真ん中（ドット）、steps は歩き出してから足を運んだ回数 */
export type DogPose =
  | { kind: 'sit' | 'stand' | 'sleep'; x: number; facing: Facing }
  | { kind: 'walk'; x: number; facing: Facing; steps: number };

/** 歩く速さ（ドット／秒） */
const SPEED = 7;
/** 足を 1 回運ぶあいだに進む距離（ドット）。足の運びを進んだ距離に合わせ、足が床をすべらないようにする */
const DOTS_PER_STEP = 2;

/** 散歩の行き先は、歩ける範囲の左端を 0、右端を 1 とした割合 */
type Act =
  | { kind: 'sit' | 'stand'; facing: Facing; seconds: number }
  | { kind: 'walk'; to: number };

/** ふだん座っている場所 */
const HOME = 0.5;

/** 昼と夕方のすごし方。HOME から始まって HOME へ戻るので、くり返しても場所が飛ばない */
const ROUTINE: readonly Act[] = [
  { kind: 'sit', facing: 'right', seconds: 8 },
  { kind: 'stand', facing: 'right', seconds: 1.5 },
  { kind: 'walk', to: 0.85 },
  { kind: 'stand', facing: 'right', seconds: 4 },
  { kind: 'stand', facing: 'left', seconds: 2 },
  { kind: 'walk', to: 0.1 },
  { kind: 'stand', facing: 'left', seconds: 2 },
  { kind: 'sit', facing: 'left', seconds: 20 },
  { kind: 'stand', facing: 'left', seconds: 1.5 },
  { kind: 'stand', facing: 'right', seconds: 1.5 },
  { kind: 'walk', to: HOME },
  { kind: 'stand', facing: 'right', seconds: 1.5 },
  { kind: 'sit', facing: 'right', seconds: 12 },
];

/** t 秒の犬の姿。null なら止まった姿（動きを減らす設定） */
export function dogPoseAt(t: number | null, time: TimeOfDay, ground: DogGround): DogPose {
  const xAt = (rate: number) => Math.round(ground.minX + (ground.maxX - ground.minX) * rate);
  const home = xAt(HOME);
  if (time === 'night') return { kind: 'sleep', x: home, facing: 'right' };
  const resting: DogPose = { kind: 'sit', x: home, facing: 'right' };
  if (t === null) return resting;

  let x = home;
  const timeline = ROUTINE.map((act) => {
    const from = x;
    if (act.kind !== 'walk') return { act, from, seconds: act.seconds };
    x = xAt(act.to);
    return { act, from, seconds: Math.abs(x - from) / SPEED };
  });
  let elapsed = t % timeline.reduce((sum, { seconds }) => sum + seconds, 0);
  for (const { act, from, seconds } of timeline) {
    if (elapsed >= seconds) {
      elapsed -= seconds;
      continue;
    }
    if (act.kind !== 'walk') return { kind: act.kind, x: from, facing: act.facing };
    const walked = Math.floor(elapsed * SPEED);
    const right = xAt(act.to) > from;
    return {
      kind: 'walk',
      x: right ? from + walked : from - walked,
      facing: right ? 'right' : 'left',
      steps: Math.floor(walked / DOTS_PER_STEP),
    };
  }
  return resting;
}
