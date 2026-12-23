'use client';

import clsx from 'clsx';
import Link from 'next/link';
import { type CSSProperties, type KeyboardEvent, type RefObject, useId } from 'react';
import { type ChatAnchor, placeChatPanel, placementStyle } from '@/src/features/mascot';
import { NAVI_CELLS } from '@/src/features/room/components/mountRoom';
import styles from '@/src/features/room/styles/RoomPanel.module.css';
import type { RoomPost, RoomSkillGroup } from '@/src/features/room/types';

type RoomPanelProps = {
  /** pc: パソコン（最新の投稿）、skills: 本棚（スキル） */
  kind: 'pc' | 'skills';
  /** 吹き出しを置く元になる、ナビの位置と画面の大きさ（チャット欄と同じ） */
  anchor: ChatAnchor;
  posts: readonly RoomPost[];
  skillGroups: readonly RoomSkillGroup[];
  /** 開いたときにフォーカスを移す先（ダイアログそのもの） */
  panelRef: RefObject<HTMLDialogElement | null>;
  onClose: () => void;
};

/**
 * パソコン・本棚を調べたときに、ナビの頭の上に出す吹き出し（モーダルでないダイアログ）。
 * 置き方はチャット欄（MascotChat）と同じ。見た目は部屋の絵に合わせ、パソコンはモニター、本棚は本の並ぶ棚にする。
 * Escape と閉じるボタンで閉じる（フォーカスを戻すのは Room）
 */
export function RoomPanel({ kind, anchor, posts, skillGroups, panelRef, onClose }: RoomPanelProps) {
  const titleId = useId();
  const placement = placeChatPanel(anchor);
  // 枠・棚板・しっぽを、部屋の絵の 1 ドットと同じ大きさで描く
  const dot = { '--dot': `${anchor.size / NAVI_CELLS}px` } as CSSProperties;

  const handleKeyDown = (event: KeyboardEvent<HTMLDialogElement>) => {
    if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
    event.preventDefault();
    // 部屋の矢印キー・Enter の操作に届かないようにする
    event.stopPropagation();
    onClose();
  };

  return (
    // チャット欄と同じく、モーダルにしない（部屋の操作を止めない）。Escape は自分で受け持つ
    <dialog
      ref={panelRef}
      open
      tabIndex={-1}
      aria-labelledby={titleId}
      className={clsx(
        styles.panel,
        kind === 'pc' ? styles.monitor : styles.bookcase,
        placement.tailX !== null && styles.withTail
      )}
      style={{ ...placementStyle(placement), ...dot }}
      onKeyDown={handleKeyDown}
      data-room-panel-dialog={kind}
    >
      <div className={styles.header}>
        <h2 id={titleId} className={styles.title}>
          {kind === 'pc' ? 'パソコン：最新の投稿' : '本棚：スキル'}
        </h2>
        <button type="button" className={styles.close} aria-label="閉じる" onClick={onClose}>
          <svg className={styles.cross} viewBox="0 0 5 5" aria-hidden="true">
            <path d="M0 0h1v1H0zM4 0h1v1H4zM1 1h1v1H1zM3 1h1v1H3zM2 2h1v1H2zM1 3h1v1H1zM3 3h1v1H3zM0 4h1v1H0zM4 4h1v1H4z" />
          </svg>
        </button>
      </div>
      <div className={styles.body}>
        {kind === 'pc' ? (
          posts.length === 0 ? (
            <p className={styles.empty}>まだ投稿がありません。</p>
          ) : (
            <ul className={styles.posts}>
              {posts.map((post) => (
                <li key={post.id}>
                  <Link href={`/blog/${post.id}/`} className={styles.postLink}>
                    {post.title}
                  </Link>
                </li>
              ))}
            </ul>
          )
        ) : skillGroups.length === 0 ? (
          <p className={styles.empty}>スキルはまだ並んでいません。</p>
        ) : (
          <dl className={styles.skills}>
            {skillGroups.map((group) => (
              <div key={group.category} className={styles.skillGroup}>
                <dt className={styles.category}>{group.category}</dt>
                <dd className={styles.names}>
                  <ul className={styles.nameList}>
                    {group.names.map((name) => (
                      <li key={name} className={styles.name}>
                        {name}
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </dialog>
  );
}
