import { describe, expect, it } from 'vitest';
import { highlightedFurniture } from '@/src/features/room/libs/highlight';
import { layoutRoom } from '@/src/features/room/libs/layout';
import {
  furnitureAt,
  RoomController,
  VISIT_MS,
  WANDER_AFTER_MS,
} from '@/src/features/room/libs/roomController';
import { furnitureOutline } from '@/src/features/room/renderer/paint';

const layout = layoutRoom(640, 368);
const env = { layout, instant: false, night: false };
const instant = { ...env, instant: true };
const spot = (id: string) => layout.furniture.find((f) => f.id === id)?.spotX ?? 0;

/** 昼の部屋で、id の前まで歩かせて立ち止まったナビ */
const standAt = (id: string) => {
  const c = new RoomController(0);
  c.update(0, instant);
  c.walkTo(spot(id), 0);
  return c;
};

describe('pose.near（ナビが前に立っている、調べられる家具）', () => {
  it.each(['desk', 'shelf', 'bed'] as const)('%s の前で立ち止まると、その家具', (id) => {
    expect(standAt(id).update(1, instant).near).toBe(id);
  });

  it('立ち止まったどの場所でも、↑ で調べる家具（examine(null)）と一致する', () => {
    for (let x = layout.minX; x <= layout.maxX; x += 1) {
      const c = standAt('desk');
      c.walkTo(x, 0);
      const { near } = c.update(1, instant);
      expect(near).toBe(furnitureAt(layout, x)?.id ?? null);
      expect(c.examine(null, 1) === null).toBe(near === null);
    }
  });

  it('歩いている・調べている・眠っている・話しているあいだは null', () => {
    const c = standAt('shelf');
    c.update(1, env);
    c.press(1, 1);
    expect(c.update(2, env)).toMatchObject({ state: 'stepping', near: null });
    c.examine('shelf', 3);
    expect(c.update(4, instant)).toMatchObject({ state: 'using', near: null });
    c.examine('bed', 5);
    expect(c.update(6, instant)).toMatchObject({ state: 'sleeping', near: null });
    c.talk(7, spot('desk'));
    expect(c.update(8, instant)).toMatchObject({ state: 'chatting', near: null });
  });

  it('ひとりで家具を見て回るあいだは null', () => {
    const c = new RoomController(0);
    expect(c.update(0, instant)).toMatchObject({ state: 'visiting', near: null });
    for (let now = 0; now < WANDER_AFTER_MS + VISIT_MS * 5; now += 100) {
      expect(c.update(now, env).near).toBeNull();
    }
  });
});

describe('highlightedFurniture', () => {
  it('前に立っている家具と、指している家具をどちらも縁取る（同じなら 1 つ）', () => {
    const pose = standAt('desk').update(1, instant);
    expect(highlightedFurniture(pose, [null, null])).toEqual(['desk']);
    expect(highlightedFurniture(pose, ['bed', 'desk', null])).toEqual(['bed', 'desk']);
  });

  it.each(['desk', 'shelf', 'bed'] as const)('使っている %s は、指しても縁取らない', (id) => {
    const c = standAt('desk');
    c.examine(id, 1);
    const pose = c.update(2, instant);
    expect(highlightedFurniture(pose, [id])).toEqual([]);
  });
});

describe('furnitureOutline', () => {
  it.each([
    [130, 100],
    [195, 390],
    [384, 200],
    [640, 368],
  ])('%i×%i: 調べられる家具だけを、部屋の内側で縁取る', (width, height) => {
    const room = layoutRoom(width, height);
    for (const f of room.furniture) {
      const outline = furnitureOutline(room, f.id);
      if (f.action === null) {
        expect(outline).toEqual([]);
        continue;
      }
      const xs = outline.map((p) => p.x);
      const ys = outline.map((p) => p.y);
      expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...xs)).toBeLessThan(width);
      expect(Math.max(...ys)).toBeLessThan(height);
      // 四角い枠ではなく、絵の左右の端のすぐ外を通る
      expect(Math.min(...xs)).toBeLessThan(f.x + f.width / 2);
      expect(Math.max(...xs)).toBeGreaterThan(f.x + f.width / 2);
    }
  });
});
