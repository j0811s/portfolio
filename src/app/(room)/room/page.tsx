import type { Metadata } from 'next';
import { metadata as rootMetadata } from '@/src/app/layout';
import { groupSkills, RoomClient } from '@/src/features/room';
import { fetchBlogList } from '@/src/libs/microcms/blog';
import { fetchSkillAll } from '@/src/libs/microcms/skill';

// microCMS 側の公開・公開終了を反映するため、1時間ごとに再生成する（未指定だとビルド時の内容のまま固定される）
export const revalidate = 3600;

export const metadata: Metadata = {
  ...rootMetadata,
  title: 'ナビの部屋',
  description: 'ナビが住んでいる部屋です。歩かせたり、家具を調べたり、話しかけたりできます。',
};

/** パソコンに出す最新の投稿の数 */
const LATEST_POSTS = 3;
/** 1 回で取得する投稿の数（microCMS の limit の上限）。最新の投稿より前のものは、ベッドで見る夢に出す */
const MAX_POSTS = 100;

export default async function RoomPage() {
  // 一覧（/blog/）と同じく、並び順は microCMS の既定（公開日の新しい順）
  const [{ contents }, skills] = await Promise.all([
    fetchBlogList('blog', { limit: MAX_POSTS, fields: 'id,title' }),
    fetchSkillAll(),
  ]);

  const posts = contents.map((post) => ({ id: post.id, title: post.title }));
  const skillGroups = groupSkills(skills);

  return (
    <>
      <h1 className="sr-only">ナビの部屋</h1>
      <RoomClient
        posts={posts.slice(0, LATEST_POSTS)}
        pastPosts={posts.slice(LATEST_POSTS)}
        skillGroups={skillGroups}
      />
    </>
  );
}
