import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/src/constants/site';
import { client } from '@/src/libs/microcms/blog';

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // 取得に失敗したら空の配列にせず、そのまま投げる。空にすると記事などが抜けた sitemap が正常な結果として
  // 最大 revalidate の間キャッシュされるため（#79）。投げれば ISR の再生成は失敗扱いになり、前回の sitemap が出続ける
  // （Next.js がエラーをログに出し、約 30 秒後に再生成をやり直す）。
  // sitemap は個別のページではないので handleMicroCMSError（400 / 404 → notFound()）は通さない
  const [posts, categories, tags] = await Promise.all([
    client.getAllContents<Blog>({ endpoint: 'blog', queries: { fields: 'id,updatedAt' } }),
    client.getAllContents<Category>({ endpoint: 'categories' }),
    client.getAllContents<Tag>({ endpoint: 'tags' }),
  ]);

  const staticPages: MetadataRoute.Sitemap = [
    {
      url: `${SITE_URL}/`,
      lastModified: new Date(),
      changeFrequency: 'daily',
      priority: 1.0,
    },
    {
      url: `${SITE_URL}/blog/`,
      lastModified: new Date(),
      changeFrequency: 'daily',
      priority: 0.9,
    },
    {
      url: `${SITE_URL}/blog/categories/`,
      lastModified: new Date(),
      changeFrequency: 'weekly',
      priority: 0.6,
    },
    {
      url: `${SITE_URL}/blog/tags/`,
      lastModified: new Date(),
      changeFrequency: 'weekly',
      priority: 0.6,
    },
    {
      url: `${SITE_URL}/blog/archive/`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.5,
    },
  ];

  const postPages: MetadataRoute.Sitemap = posts.map((post) => ({
    url: `${SITE_URL}/blog/${post.id}/`,
    lastModified: post.updatedAt ? new Date(post.updatedAt) : new Date(),
    changeFrequency: 'monthly',
    priority: 0.8,
  }));

  const categoryPages: MetadataRoute.Sitemap = categories.map((cat) => ({
    url: `${SITE_URL}/blog/categories/${cat.id}/`,
    lastModified: new Date(),
    changeFrequency: 'weekly',
    priority: 0.7,
  }));

  const tagPages: MetadataRoute.Sitemap = tags.map((tag) => ({
    url: `${SITE_URL}/blog/tags/${tag.id}/`,
    lastModified: new Date(),
    changeFrequency: 'weekly',
    priority: 0.6,
  }));

  return [...staticPages, ...postPages, ...categoryPages, ...tagPages];
}
