'use client';

import dynamic from 'next/dynamic';
import styles from '@/src/features/room/styles/Room.module.css';
import type { RoomPost, RoomSkillGroup } from '@/src/features/room/types';

/**
 * 部屋はブラウザだけで描く（キャンバスと、ナビの WebGL を使うため）。
 * ナビの three はさらに、部屋が出てからブラウザが空いたときに Room が読み込む
 */
const RoomDynamic = dynamic(() => import('./Room').then((m) => ({ default: m.Room })), {
  ssr: false,
  loading: () => <div className={styles.room} aria-hidden="true" />,
});

type RoomClientProps = {
  posts: readonly RoomPost[];
  pastPosts: readonly RoomPost[];
  skillGroups: readonly RoomSkillGroup[];
};

export function RoomClient({ posts, pastPosts, skillGroups }: RoomClientProps) {
  return <RoomDynamic posts={posts} pastPosts={pastPosts} skillGroups={skillGroups} />;
}
