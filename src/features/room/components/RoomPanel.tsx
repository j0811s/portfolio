'use client';

import { faXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import clsx from 'clsx';
import Link from 'next/link';
import { type KeyboardEvent, type RefObject, useId } from 'react';
import { placementStyle } from '@/src/features/mascot/components/MascotChat';
import { type ChatAnchor, placeChatPanel } from '@/src/features/mascot/libs/chatPlacement';
import chatStyles from '@/src/features/mascot/styles/MascotChat.module.css';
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
 * 置き方と見た目はチャット欄（MascotChat）と同じ。Escape と閉じるボタンで閉じる（フォーカスを戻すのは Room）
 */
export function RoomPanel({ kind, anchor, posts, skillGroups, panelRef, onClose }: RoomPanelProps) {
  const titleId = useId();
  const placement = placeChatPanel(anchor);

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
      className={clsx(chatStyles.panel, placement.tailX !== null && chatStyles.withTail)}
      style={placementStyle(placement)}
      onKeyDown={handleKeyDown}
      data-room-panel-dialog={kind}
    >
      <div className={chatStyles.header}>
        <h2 id={titleId} className={chatStyles.title}>
          {kind === 'pc' ? 'パソコン：最新の投稿' : '本棚：スキル'}
        </h2>
        <button type="button" className={chatStyles.close} aria-label="閉じる" onClick={onClose}>
          <FontAwesomeIcon icon={faXmark} />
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
