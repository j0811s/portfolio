import { blogPostToMarkdown } from '@/src/libs/markdown/blogPostToMarkdown';
import { markdownResponse } from '@/src/libs/markdown/markdownResponse';
import { fetchAllBlogId, fetchBlogDetail } from '@/src/libs/microcms/blog';

export const revalidate = 3600;

export async function generateStaticParams() {
  const ids = await fetchAllBlogId('blog');
  return ids.map((id) => ({ postId: id }));
}

/**
 * 記事の Markdown（agent view の raw 版）。公開済みの記事だけを返す（下書きキーは読まない）。
 * `notFound()` を含め、取得のエラーはそのまま投げる
 * （Next.js が 404 にする。ISR の再生成が失敗したときは前回の内容が出続ける）。
 */
export async function GET(_request: Request, { params }: { params: Promise<{ postId: string }> }) {
  const { postId } = await params;
  const post = await fetchBlogDetail('blog', postId);

  return markdownResponse(blogPostToMarkdown(post));
}
