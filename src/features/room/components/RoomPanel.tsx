'use client';

import clsx from 'clsx';
import Link from 'next/link';
import { type CSSProperties, type KeyboardEvent, type RefObject, useId, useState } from 'react';
import { type ChatAnchor, placeChatPanel, placementStyle } from '@/src/features/mascot';
import { NAVI_CELLS } from '@/src/features/room/components/mountRoom';
import { pickDream } from '@/src/features/room/libs/dream';
import styles from '@/src/features/room/styles/RoomPanel.module.css';
import type { RoomPanelKind, RoomPost, RoomSkillGroup } from '@/src/features/room/types';

const TITLES: Record<RoomPanelKind, string> = {
  pc: 'パソコン：最新の投稿',
  skills: '本棚：スキル',
  dream: '夢：過去の投稿',
};

const LOOKS: Record<RoomPanelKind, string> = {
  pc: styles.monitor,
  skills: styles.bookcase,
  dream: styles.dream,
};

type RoomPanelProps = {
  kind: RoomPanelKind;
  /** 吹き出しを置く元になる、ナビの位置と画面の大きさ（チャット欄と同じ） */
  anchor: ChatAnchor;
  posts: readonly RoomPost[];
  pastPosts: readonly RoomPost[];
  skillGroups: readonly RoomSkillGroup[];
  /** 開いたときにフォーカスを移す先（ダイアログそのもの） */
  panelRef: RefObject<HTMLDialogElement | null>;
  takeOverPostNavigation: (post: RoomPost) => boolean;
  onClose: () => void;
};

type PostLinkProps = Pick<RoomPanelProps, 'takeOverPostNavigation'> & {
  post: RoomPost;
  className: string;
};

function PostLink({ post, className, takeOverPostNavigation }: PostLinkProps) {
  return (
    <Link
      href={`/blog/${post.id}/`}
      className={className}
      onNavigate={(event) => {
        if (takeOverPostNavigation(post)) event.preventDefault();
      }}
    >
      {post.title}
    </Link>
  );
}

type DreamProps = Pick<RoomPanelProps, 'takeOverPostNavigation'> & { posts: readonly RoomPost[] };

function Dream({ posts, takeOverPostNavigation }: DreamProps) {
  const [post, setPost] = useState(() => pickDream(posts, null, Math.random));
  if (!post) return null;
  return (
    <div className={styles.dreamBody}>
      <p>こんな夢を見た…</p>
      <p aria-live="polite">
        <PostLink
          post={post}
          className={styles.dreamLink}
          takeOverPostNavigation={takeOverPostNavigation}
        />
      </p>
      {posts.length > 1 && (
        <button
          type="button"
          className={styles.dreamNext}
          onClick={() => setPost(pickDream(posts, post, Math.random))}
        >
          別の夢を見る
        </button>
      )}
    </div>
  );
}

/**
 * Escape と閉じるボタンで閉じる（フォーカスを戻すのは Room）
 */
export function RoomPanel({
  kind,
  anchor,
  posts,
  pastPosts,
  skillGroups,
  panelRef,
  takeOverPostNavigation,
  onClose,
}: RoomPanelProps) {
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
      className={clsx(styles.panel, LOOKS[kind], placement.tailX !== null && styles.withTail)}
      style={{ ...placementStyle(placement), ...dot }}
      onKeyDown={handleKeyDown}
      data-room-panel-dialog={kind}
    >
      <div className={styles.header}>
        <h2 id={titleId} className={styles.title}>
          {TITLES[kind]}
        </h2>
        <button type="button" className={styles.close} aria-label="閉じる" onClick={onClose}>
          <svg className={styles.cross} viewBox="0 0 5 5" aria-hidden="true">
            <path d="M0 0h1v1H0zM4 0h1v1H4zM1 1h1v1H1zM3 1h1v1H3zM2 2h1v1H2zM1 3h1v1H1zM3 3h1v1H3zM0 4h1v1H0zM4 4h1v1H4z" />
          </svg>
        </button>
      </div>
      <div className={styles.body}>
        {kind === 'dream' ? (
          <Dream posts={pastPosts} takeOverPostNavigation={takeOverPostNavigation} />
        ) : kind === 'pc' ? (
          posts.length === 0 ? (
            <p className={styles.empty}>まだ投稿がありません。</p>
          ) : (
            <ul className={styles.posts}>
              {posts.map((post) => (
                <li key={post.id}>
                  <PostLink
                    post={post}
                    className={styles.postLink}
                    takeOverPostNavigation={takeOverPostNavigation}
                  />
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
