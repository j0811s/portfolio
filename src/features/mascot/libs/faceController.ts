import type { FaceName } from './faces';

/** 顔の切り替えを求めるイベント。 */
export type FaceEvent =
  | 'click'
  | 'navStart'
  | 'navEnd'
  | 'theme'
  | 'readEnd'
  /** チャットの返事を待ち始めた */
  | 'chatWait'
  /** チャットの返事が届いた */
  | 'chatReply'
  /** チャットの返事を受け取れなかった */
  | 'chatError'
  /** 返事を待っている途中でチャット欄が閉じた */
  | 'chatCancel';

/** チャット欄（MascotChat）が伝える表情のきっかけ。閉じたとき（chatCancel）は欄ではなく MascotChatBridge が伝える */
export type ChatFaceEvent = Extract<FaceEvent, 'chatWait' | 'chatReply' | 'chatError'>;

type Active = {
  /** この表情を出したイベント（after の判定に使う） */
  event: FaceEvent;
  face: Exclude<FaceName, 'eyes'>;
  priority: number;
  startedAt: number;
  duration: number;
};

type Rule = {
  /** 出す表情。null なら今の表情を消していつもの目に戻す */
  face: Active['face'] | null;
  duration: number;
  priority: number;
  /**
   * このイベントが出した表情を表示しているときだけ切り替える（ほかのときは何もしない）。
   * 指定したイベントは優先度で比べない（「待っている顔を終わらせる」きっかけのため）
   */
  after?: FaceEvent;
};

/** イベントごとの表情・表示時間・優先度。表示中より優先度が低い要求は捨てる */
const RULES: Record<FaceEvent, Rule> = {
  readEnd: { face: 'heart', duration: 2500, priority: 1 },
  click: { face: 'smile', duration: 1500, priority: 2 },
  theme: { face: 'surprise', duration: 1200, priority: 3 },
  navStart: { face: 'loading', duration: 10000, priority: 4 },
  navEnd: { face: 'check', duration: 800, priority: 4, after: 'navStart' },
  // 返事を待つ上限は、サーバーの API の打ち切り（20 秒 × 再試行 1 回）とチャット欄の取り消し（45 秒。そのとき chatError で終わる）より長くする。
  // 届かないまま読み込み中が残り続けないための保険
  chatWait: { face: 'loading', duration: 60000, priority: 4 },
  chatReply: { face: 'smile', duration: 1500, priority: 4, after: 'chatWait' },
  chatError: { face: 'surprise', duration: 1200, priority: 4, after: 'chatWait' },
  chatCancel: { face: null, duration: 0, priority: 4, after: 'chatWait' },
};

/** 顔の画面の表情を、優先度と表示時間で切り替える状態機械。 */
export class FaceController {
  private active: Active | null = null;

  /**
   * 表情を求める。表示中より優先度が低ければ捨て、同じか高ければ置き換える。
   * after のあるイベントは、そのイベントが出した表情を表示しているときだけ切り替える。
   */
  request(event: FaceEvent, now: number): void {
    const rule = RULES[event];
    const showing = this.showing(now);
    if (rule.after !== undefined) {
      if (showing?.event !== rule.after) return;
    } else if (showing && rule.priority < showing.priority) {
      return;
    }

    this.active =
      rule.face === null
        ? null
        : {
            event,
            face: rule.face,
            priority: rule.priority,
            startedAt: now,
            duration: rule.duration,
          };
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
