import { type ChatAnchor, sameChatAnchor } from '@/src/features/mascot';

/** 頭の上の吹き出しの幅の上限（CSS px） */
export const BUBBLE_MAX_WIDTH = 260;

/**
 * ナビの今の位置（吹き出しを置く元）。mountRoom のループが毎フレーム publish し、頭の上の吹き出し（NaviBubble）だけが読む。
 * Room の state にすると、ナビが歩くあいだ部屋全体を 15fps で描き直すため、分けて持つ
 */
export class NaviAnchorStore {
  private anchor: ChatAnchor | null = null;
  private readonly listeners = new Set<() => void>();

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  get = (): ChatAnchor | null => this.anchor;

  publish(next: ChatAnchor): void {
    if (this.anchor && sameChatAnchor(this.anchor, next)) return;
    this.anchor = next;
    for (const listener of this.listeners) listener();
  }
}
