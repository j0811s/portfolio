'use client';

import { type CSSProperties, useEffect, useState, useSyncExternalStore } from 'react';
import { type ChatAnchor, placeChatPanel } from '@/src/features/mascot';
import { BUBBLE_MAX_WIDTH, type NaviAnchorStore } from '@/src/features/room/components/naviAnchor';
import styles from '@/src/features/room/styles/NaviBubble.module.css';

/** 頭の上に出す言葉。同じ文でも、言い直すたびに key を変える */
export type NaviSpeech = { key: string; text: string };

/** 言葉を頭の上に出しておく時間（終わりの消えていく動きを含む） */
export const BUBBLE_MS = 6_000;

/** 頭の上にだけ置く（下や横には回さない）ので、高さの下限は無い */
const BUBBLE_SIZE = { maxWidth: BUBBLE_MAX_WIDTH, minHeight: 0 };

/**
 * 吹き出しをナビの頭の上に置く。幅は中の文に合わせて縮むので、しっぽの位置（--tail。吹き出しの幅に対する割合）が
 * ナビの中心に来るように、その割合だけ左へずらす（画面の端では、文が短くてもしっぽが吹き出しから外れない）
 */
const bubbleStyle = (anchor: ChatAnchor): CSSProperties => {
  const { left, width, y, tailX } = placeChatPanel(anchor, BUBBLE_SIZE);
  const tail = tailX ?? width / 2;
  return {
    left: `${left + tail}px`,
    bottom: `${y}px`,
    maxWidth: `${width}px`,
    animationDuration: `${BUBBLE_MS}ms`,
    ...{ '--tail': `${width > 0 ? (tail / width) * 100 : 50}%` },
  };
};

function BubbleAtNavi({ anchors, text }: { anchors: NaviAnchorStore; text: string }) {
  const anchor = useSyncExternalStore(anchors.subscribe, anchors.get, () => null);
  if (!anchor) return null;
  return (
    // 同じ文がチャットログ（と読み上げの器）にあるので、支援技術には出さない
    <div className={styles.bubble} style={bubbleStyle(anchor)} aria-hidden="true" data-navi-bubble>
      <span className={styles.text}>{text}</span>
    </div>
  );
}

type NaviBubbleProps = {
  /** ナビの最新の言葉（返事・失敗の案内）。key が変わるたびに出し直す */
  speech: NaviSpeech | null;
  anchors: NaviAnchorStore;
  /** 頭の上に別の吹き出し（パソコン・本棚・夢）が出ているあいだは出さない */
  covered: boolean;
};

/** ナビの頭の上に、最新の言葉を BUBBLE_MS のあいだ出す */
export function NaviBubble({ speech, anchors, covered }: NaviBubbleProps) {
  const [expiredKey, setExpiredKey] = useState<string | null>(null);
  const key = speech?.key ?? null;

  useEffect(() => {
    if (key === null) return;
    const timer = window.setTimeout(() => setExpiredKey(key), BUBBLE_MS);
    return () => window.clearTimeout(timer);
  }, [key]);

  if (!speech || covered || speech.key === expiredKey) return null;
  return <BubbleAtNavi key={speech.key} anchors={anchors} text={speech.text} />;
}
