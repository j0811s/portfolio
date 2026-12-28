import { type DogPose, dogPoseAt } from '@/src/features/room/libs/dogRoutine';
import { DOG, type DogGround } from '@/src/features/room/libs/layout';
import type { TimeOfDay } from '@/src/features/room/libs/timeOfDay';
import { type Box, type Color, type Raster, SURFACE } from './raster';

type Eyes = 'open' | 'closed';

const COAT: Record<string, Color> = {
  o: 0x8d8480,
  w: 0xffffff,
  s: 0xd3d6e2,
  g: 0xb3b7c6,
  e: 0xc98f5e,
  d: 0xa06c42,
  k: 0x3d3f47,
  c: 0xff7e0f,
};
/** 絵の 1 文字の色。l・r は目の 2 ドットで、開いた目は前の 1 ドットだけ、閉じた目は横線になる */
const COLORS: Record<Eyes, Record<string, Color>> = {
  open: { ...COAT, l: COAT.w, r: COAT.k },
  closed: { ...COAT, l: COAT.k, r: COAT.k },
};

// 絵はすべて右向きで、1 文字が 1 ドット（. は透明）。左向きは裏返して描く

const HEAD = [
  '..........ooooo.....',
  '.........owwwwwo....',
  '........oeewwwwwo...',
  '........oeewlrwwoo..',
  '........oeewwwwwwkk.',
  '........oddwwwwwwwo.',
  '.........oowwwwsoo..',
];

const STANDING_BODY = [
  '..oooooooooooo......',
  '..owwwwwwwccccco....',
  '..owwwwwwwwwwwwo....',
  '..owwwsssssswwo.....',
];
const STANDING_LEGS = ['..owwggoooggwwo.....', '..owwggo.oggwwo.....', '..owwggo.oggwwo.....'];

/** 歩く足の 4 コマ。奥の足を上げる → 奥の足を踏み出す → 手前の足を上げる → 手前の足を踏み出す */
const STRIDES = [
  ['..owwggoooggwwo.....', '..owwggo.oggwwo.....', '..owwoo...oowwo.....'],
  ['.oggoowwowwooggo....', 'oggo.owwowwo.oggo...'],
  ['..owwggoooggwwo.....', '..owwggo.oggwwo.....', '..oooggo.oggooo.....'],
  ['.owwooggoggoowwo....', 'owwo.oggoggo.owwo...'],
];

/** 立てたしっぽ。2 コマで振る */
const RAISED_TAIL = [
  ['.oo.....', 'owwo....', 'owwo....', '.owwo...', '..owwo..'],
  ['..oo....', '.owwo...', '.owwo...', '.owwo...', '..owwo..'],
];

const SITTING_BODY = [
  '.........owccccco...',
  '........owwwwwwwo...',
  '......oowwwwwwwwo...',
  '.....owwwsswwgwwo...',
  '.....owwwwwswgwwo...',
  '.....osswwwwwgwwwo..',
];
const SITTING_TAIL = [
  ['.oooo...', 'owwww...'],
  ['.oo.....', 'owwoo...', '.owww...'],
];

const SLEEPING_BODY = [
  '..owwwwwwwoo........',
  '.owwwwwwwwwwo.......',
  '.owwwwwwwwwwo.......',
  'owwwwwwwwwwwo.......',
  'owwwwwwwwwwwo.......',
  'owwwwssssswwo.......',
  'osssswwwwwosssswww..',
];
/** 伏せた背中。2 コマで息をする */
const SLEEPING_BACK = [['....oooooo..........'], ['....oooooo..........', '...owwwwwwo.........']];

/** rows の下端を bottom（この行は含まない）にそろえて描く */
function drawRows(
  r: Raster,
  rows: readonly string[],
  { x, facing }: DogPose,
  bottom: number,
  eyes: Eyes = 'open'
): void {
  const half = DOG.width / 2;
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      if (row[i] === '.') continue;
      const dotX = facing === 'right' ? x - half + i : x + half - 1 - i;
      r.dot(dotX, bottom - rows.length + j, COLORS[eyes][row[i]], SURFACE.creature);
    }
  });
}

/** 胴の下端を bottom にして、立った上半身を描く */
function drawUpright(r: Raster, pose: DogPose, bottom: number, wag: number, eyes: Eyes): void {
  drawRows(r, RAISED_TAIL[wag], pose, bottom - 3);
  drawRows(r, STANDING_BODY, pose, bottom);
  drawRows(r, HEAD, pose, bottom - 3, eyes);
}

/** y は足元（この行は含まない）。t はしっぽ・まばたき・寝息の時刻（秒）で、null なら止まった絵 */
export function drawDogPose(r: Raster, pose: DogPose, y: number, t: number | null): void {
  const eyes: Eyes = t !== null && t % 4.5 > 4.3 ? 'closed' : 'open';
  const wag = t !== null && t % 6 < 1.8 && Math.sin(t * 11) > 0 ? 1 : 0;
  switch (pose.kind) {
    case 'sleep': {
      const breath = t !== null && Math.sin(t * 1.2) > 0 ? 1 : 0;
      drawRows(r, SLEEPING_BACK[breath], pose, y - SLEEPING_BODY.length);
      drawRows(r, SLEEPING_BODY, pose, y);
      drawRows(r, HEAD, pose, y, 'closed');
      break;
    }
    case 'sit':
      drawRows(r, SITTING_TAIL[wag], pose, y);
      drawRows(r, SITTING_BODY, pose, y);
      drawRows(r, HEAD, pose, y - SITTING_BODY.length, eyes);
      break;
    case 'stand':
      drawRows(r, STANDING_LEGS, pose, y);
      drawUpright(r, pose, y - STANDING_LEGS.length, wag, eyes);
      break;
    case 'walk': {
      // 足を踏み出すコマは足が低く、体も 1 ドット沈む
      const legs = STRIDES[pose.steps % STRIDES.length];
      drawRows(r, legs, pose, y);
      drawUpright(r, pose, y - legs.length, pose.steps % RAISED_TAIL.length, eyes);
      break;
    }
  }
}

/** 白い犬。昼と夕方は座ったり立ったりして、ときどき少し歩く。夜は眠る */
export function drawDog(r: Raster, ground: DogGround, t: number | null, time: TimeOfDay): void {
  drawDogPose(r, dogPoseAt(t, time, ground), ground.y, t);
}

/** 歩く範囲のどこで、どちらを向いても、絵が収まる範囲 */
export const dogBox = ({ y, minX, maxX }: DogGround): Box => ({
  x: minX - DOG.width / 2,
  y: y - DOG.height,
  width: maxX - minX + DOG.width,
  height: DOG.height,
});
