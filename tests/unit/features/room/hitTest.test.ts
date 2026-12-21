import { describe, expect, it } from 'vitest';
import { hitTest, naviRect } from '@/src/features/room/libs/hitTest';
import { layoutRoom } from '@/src/features/room/libs/layout';
import { RoomController, type RoomPose } from '@/src/features/room/libs/roomController';

const layout = layoutRoom(640, 368);
const env = { layout, instant: true, night: false };

/** x に立っているナビの姿 */
const standingAt = (x: number): RoomPose => {
  const c = new RoomController(0);
  c.update(0, env);
  c.walkTo(x, 0);
  return c.update(1, env);
};

const center = (id: string) => {
  const f = layout.furniture.find((item) => item.id === id);
  if (!f) throw new Error(`${id} が無い`);
  return { x: f.x + f.width / 2, y: f.y + f.height / 2, spotX: f.spotX };
};

describe('hitTest', () => {
  it('ナビの体をクリックするとナビ（見えていなければ、その場所のもの）', () => {
    const pose = standingAt(300);
    expect(hitTest(layout, pose, 300, layout.walkY - 10, true)).toEqual({ kind: 'navi' });
    expect(hitTest(layout, pose, 300, layout.walkY - 10, false)).toEqual({ kind: 'walk', x: 300 });
  });

  it('ナビが机の前にいても、ナビの体を先に見る', () => {
    const pose = standingAt(center('desk').spotX);
    expect(hitTest(layout, pose, pose.x, layout.walkY - 5, true)).toEqual({ kind: 'navi' });
  });

  it('ベッドで寝転んでいるナビは、重なっているベッドより先に見る（見えていなければベッド）', () => {
    const lying = new RoomController(0).update(0, { ...env, night: true });
    const x = layout.pillow.x;
    const y = layout.pillow.y - 3;
    const bed = layout.furniture.find((f) => f.id === 'bed');
    // 押した点は、寝転んだナビとベッドの両方の範囲に入っている
    expect(bed && x >= bed.x && x < bed.x + bed.width && y >= bed.y).toBe(true);
    expect(hitTest(layout, lying, x, y, true)).toEqual({ kind: 'navi' });
    expect(hitTest(layout, lying, x, y, false)).toEqual({ kind: 'examine', id: 'bed' });
  });

  it('机・本棚・ベッドをクリックすると調べる', () => {
    const pose = standingAt(300);
    for (const id of ['desk', 'shelf', 'bed']) {
      const c = center(id);
      expect(hitTest(layout, pose, c.x, c.y, true)).toEqual({ kind: 'examine', id });
    }
  });

  it('窓・植物をクリックすると、その前へ歩く', () => {
    const pose = standingAt(100);
    for (const id of ['window', 'plant']) {
      const c = center(id);
      expect(hitTest(layout, pose, c.x, c.y, true)).toEqual({ kind: 'walk', x: c.spotX });
    }
  });

  it('床・壁をクリックすると、その x へ歩く', () => {
    const pose = standingAt(100);
    expect(hitTest(layout, pose, 250.4, layout.walkY, true)).toEqual({ kind: 'walk', x: 250 });
    expect(hitTest(layout, pose, 250, layout.wallTop + 5, true)).toEqual({ kind: 'walk', x: 250 });
  });
});

describe('naviRect', () => {
  it('寝転んでいるときは、横に長い範囲になる', () => {
    const c = new RoomController(0);
    const lying = c.update(0, { ...env, night: true });
    const r = naviRect(lying);
    expect(lying.lying).toBe(true);
    expect(r.width).toBeGreaterThan(r.height);
    expect(r.y + r.height).toBe(layout.pillow.y);
  });
});
