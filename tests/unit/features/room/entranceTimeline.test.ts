import { describe, expect, it } from 'vitest';
import {
  doorGeometry,
  ENTRANCE_MS,
  entranceFrame,
  HOLD_MS,
} from '@/src/features/room/libs/entranceTimeline';

const STAGES = {
  PC: { width: 422, height: 243, floor: 236 },
  スマホの縦向き: { width: 187, height: 386, floor: 376 },
  スマホの横向き: { width: 480, height: 159, floor: 149 },
};

describe('entranceFrame', () => {
  it('部屋の準備を待つ時刻には、ナビがドアの前に着いていて、ドアは閉じている', () => {
    expect(entranceFrame(HOLD_MS)).toMatchObject({ run: 1, lit: true, open: 0, enter: 0, zoom: 0 });
  });
});

describe.each(Object.entries(STAGES))('doorGeometry（%s）', (_, stage) => {
  it('終わりには、開いた所が画面を覆い、部屋の絵が元の大きさで真ん中にある', () => {
    const { opening, room } = doorGeometry(stage, entranceFrame(ENTRANCE_MS));
    expect(opening.x).toBeLessThanOrEqual(0);
    expect(opening.y).toBeLessThanOrEqual(0);
    expect(opening.x + opening.width).toBeGreaterThanOrEqual(stage.width);
    expect(opening.y + opening.height).toBeGreaterThanOrEqual(stage.height);
    expect(room).toEqual({ scale: 1, centerY: stage.height / 2 });
  });

  it('開いているあいだ、見えている所はいつも部屋の絵で埋まっている', () => {
    for (let ms = HOLD_MS; ms <= ENTRANCE_MS; ms += 10) {
      const { opening, room } = doorGeometry(stage, entranceFrame(ms));
      const halfWidth = (stage.width * room.scale) / 2;
      const halfHeight = (stage.height * room.scale) / 2;
      const left = Math.max(0, opening.x);
      const right = Math.min(stage.width, opening.x + opening.width);
      const top = Math.max(0, opening.y);
      const bottom = Math.min(stage.height, opening.y + opening.height);
      expect(left, `${ms}ms の左`).toBeGreaterThanOrEqual(stage.width / 2 - halfWidth);
      expect(right, `${ms}ms の右`).toBeLessThanOrEqual(stage.width / 2 + halfWidth);
      expect(top, `${ms}ms の上`).toBeGreaterThanOrEqual(room.centerY - halfHeight);
      expect(bottom, `${ms}ms の下`).toBeLessThanOrEqual(room.centerY + halfHeight);
    }
  });
});
