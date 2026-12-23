import { createRef } from 'react';
import { type ChatAnchor, sameChatAnchor } from '@/src/features/mascot/libs/chatPlacement';
import type { ChatFaceEvent, FaceController } from '@/src/features/mascot/libs/faceController';
import type { Point, Viewport } from '@/src/features/mascot/libs/placement';

/**
 * 話す姿を切り替える状態機械（出かける流れの TripController・部屋の RoomController）。
 * talk は話し始められたか（つままれているときなどは false で、欄を開かない）を返す
 */
export type ChatTalker = {
  talk(now: number): boolean;
  endTalk(now: number): void;
};

/**
 * Mascot（レンダラーの effect）とチャット欄（MascotTalk）をつなぐ。
 *
 * - Mascot は家の位置が決まるたびに publish し、体のタップで open、ドラッグの始まりで dismiss を呼ぶ
 * - MascotTalk は useSyncExternalStore で欄の位置（開いていなければ null）を読み、ボタン・Escape・閉じるボタンで open・close を呼ぶ
 *
 * 開く・閉じると状態機械（ChatTalker）の話す姿（talk・endTalk）を切り替え、閉じたら返事を待つ顔もやめる。
 * フォーカスは、開く前にフォーカスがあった要素へ戻す（ドラッグで閉じたときは戻さない）
 */
export class MascotChatBridge {
  /** チャット欄の入力欄。開いたとき、もう開いていればそこへフォーカスを移す */
  readonly inputRef = createRef<HTMLTextAreaElement>();
  /** 開いているときの欄の位置。閉じていれば null */
  private anchor: ChatAnchor | null = null;
  /** 最後に publish された家の位置。レンダラーを作れない（WebGL が使えない）と null のままで、開かない */
  private latest: ChatAnchor | null = null;
  private opener: HTMLElement | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly talker: ChatTalker,
    private readonly faces: FaceController
  ) {}

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getAnchor = (): ChatAnchor | null => this.anchor;

  /**
   * 家の位置を伝える（Mascot が transform を書くたび）。欄は家（+ フッターの持ち上げ）の上に置く。
   * 話しているあいだは家にいるため、出かけている分は足さない（出かけているときにキーボードで開いたら、欄の下の家へ歩いて帰ってくる）
   */
  publish(home: Point, lift: number, size: number, viewport: Viewport): void {
    const next: ChatAnchor = { x: home.x, y: home.y + lift, size, viewport };
    if (this.latest && sameChatAnchor(this.latest, next)) return;
    this.latest = next;
    if (this.anchor) this.setAnchor(next);
  }

  /** 欄を開く。つままれている・滑っている間は開かない。もう開いていれば、入力欄へフォーカスを移すだけにする */
  open = (): void => {
    if (this.anchor) {
      this.inputRef.current?.focus();
      return;
    }
    if (!this.latest || !this.talker.talk(performance.now())) return;
    const active = document.activeElement;
    this.opener = active instanceof HTMLElement && active !== document.body ? active : null;
    this.setAnchor(this.latest);
  };

  /** 欄を閉じて、開く前の要素へフォーカスを戻す（Escape・閉じるボタン） */
  close = (): void => {
    const opener = this.end();
    if (opener?.isConnected) opener.focus();
  };

  /** 欄を閉じる。フォーカスは戻さない（体をつまんだとき。held のまま） */
  dismiss(): void {
    this.end();
  }

  /** 返事を待つ・返事が来た・失敗したときの表情 */
  face = (event: ChatFaceEvent): void => {
    this.faces.request(event, performance.now());
  };

  private end(): HTMLElement | null {
    if (!this.anchor) return null;
    const now = performance.now();
    this.talker.endTalk(now);
    this.faces.request('chatCancel', now);
    const opener = this.opener;
    this.opener = null;
    this.setAnchor(null);
    return opener;
  }

  private setAnchor(anchor: ChatAnchor | null): void {
    this.anchor = anchor;
    for (const listener of this.listeners) listener();
  }
}
