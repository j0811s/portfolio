import type { Metadata } from 'next';
import { cache } from 'react';
import { AgentView } from '@/src/features/agent-view';
import { blogPostToMarkdown } from '@/src/libs/markdown/blogPostToMarkdown';
import { fetchAllBlogId, fetchBlogDetail } from '@/src/libs/microcms/blog';
import { metadata as rootMetadata } from '@/src/app/layout';

export const revalidate = 3600;

// 公開済みの記事だけを取得する（下書きキーは読まない）
const getBlogDetail = cache((postId: string) => fetchBlogDetail('blog', postId));

type Props = {
  params: Promise<{ postId: string }>;
};

export async function generateStaticParams() {
  const ids = await fetchAllBlogId('blog');
  return ids.map((id) => ({ postId: id }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { postId } = await params;
  const post = await getBlogDetail(postId);

  return {
    ...rootMetadata,
    title: `${post.title}（agent view）`,
    description: `「${post.title}」を Markdown で表示するページです。`,
    robots: { index: false, follow: false },
    alternates: { canonical: `/blog/${post.id}/` },
  };
}

export default async function BlogAgentPage({ params }: Props) {
  const { postId } = await params;
  const post = await getBlogDetail(postId);

  return (
    <AgentView
      title={post.title}
      markdown={blogPostToMarkdown(post)}
      rawHref={`/blog/${post.id}/index.md`}
      humanHref={`/blog/${post.id}/`}
    />
  );
}
