import type { Metadata } from 'next';
import { listPath } from '@/src/libs/blog/listPath';
import { SITE_URL } from '@/src/constants/site';
import { BlogListLayout } from '@/src/features/blog';
import { client, fetchBlogDetail, fetchBlogList } from '@/src/libs/microcms/blog';
import { LIMIT } from '@/src/constants/blog';

type Props = {
  params: Promise<{
    tagId: string;
  }>;
};

export const revalidate = 3600;

export async function generateStaticParams() {
  const tags = await client.getAllContents({ endpoint: 'tags' });

  return tags.map(({ id }) => ({ tagId: id }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { tagId } = await params;
  const tag = await fetchBlogDetail('tags', tagId);

  return {
    title: `${tag?.name ?? ''} | 投稿`,
    description: `「${tag?.name ?? 'タグ'}」の一覧ページです。`,
    openGraph: {
      description: `「${tag?.name ?? 'タグ'}」の一覧ページです。`,
    },
    alternates: { canonical: listPath('tags', tagId) },
  };
}

export default async function Page({ params }: Props) {
  const { tagId } = await params;
  const [{ contents, totalCount }, tagContent] = await Promise.all([
    fetchBlogList('blog', { limit: LIMIT, filters: `tag[contains]${tagId}` }),
    fetchBlogDetail('tags', tagId),
  ]);
  const tagName = tagContent.name;

  const breadcrumb = [
    { name: 'トップページ', url: SITE_URL },
    { name: '投稿', url: `/blog/` },
    { name: tagName, url: listPath('tags', tagId) },
  ];

  const type = {
    slug: 'tags' as const,
    id: tagId,
    name: tagName,
  };

  return (
    <BlogListLayout
      breadcrumb={breadcrumb}
      title={tagName}
      contents={contents}
      pager={{ totalCount, limit: LIMIT, currentPage: 1 }}
      type={type}
    />
  );
}
