import type { FaceName } from './faces';

/** 顔の切り替えを求めるイベント。 */
export type FaceEvent = 'click' | 'navStart' | 'navEnd' | 'theme' | 'readEnd';

type Active = {
  face: Exclude<FaceName, 'eyes'>;
  priority: number;
  startedAt: number;
  duration: number;
};

const PRIORITY: Record<FaceEvent, number> = {
  navStart: 4,
  navEnd: 4,
  theme: 3,
  click: 2,
  readEnd: 1,
};

const SHOWN: Record<Exclude<FaceEvent, 'navEnd'>, { face: Active['face']; duration: number }> = {
  click: { face: 'smile', duration: 1500 },
  theme: { face: 'surprise', duration: 1200 },
  readEnd: { face: 'heart', duration: 2500 },
  navStart: { face: 'loading', duration: 10000 },
};

const CHECK_DURATION = 800;

/** 顔の画面の表情を、優先度と表示時間で切り替える状態機械。 */
export class FaceController {
  private active: Active | null = null;

  /** 表情を求める。表示中より優先度が低ければ捨て、同じか高ければ置き換える。 */
  request(event: FaceEvent, now: number): void {
    const showing = this.showing(now);
    const priority = PRIORITY[event];
    if (showing && priority < showing.priority) return;

    if (event === 'navEnd') {
      if (showing?.face !== 'loading') return;
      this.active = {
        face: 'check',
        priority,
        startedAt: now,
        duration: CHECK_DURATION,
      };
      return;
    }
    this.active = { ...SHOWN[event], priority, startedAt: now };
  }

  /** 今の時刻に表示する表情を返す。期限が切れていれば 'eyes'。 */
  current(now: number): FaceName {
    return this.showing(now)?.face ?? 'eyes';
  }

  private showing(now: number): Active | null {
    const a = this.active;
    return a && now < a.startedAt + a.duration ? a : null;
  }
}
