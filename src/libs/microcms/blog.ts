// https://blog.microcms.io/microcms-next15-jamstack-blog/
import { createClient } from 'microcms-js-sdk';
import { unstable_cache } from 'next/cache';
import { cache } from 'react';
import { handleMicroCMSError } from './handleMicroCMSError';
import type { MicroCMSListResponse, MicroCMSQueries, CustomRequestInit } from 'microcms-js-sdk';

if (!process.env.MICROCMS_SERVICE_DOMAIN) {
  throw new Error('MICROCMS_SERVICE_DOMAIN is required');
}

if (!process.env.MICROCMS_API_KEY) {
  throw new Error('MICROCMS_API_KEY is required');
}

// API取得用のクライアントを作成
export const client = createClient({
  serviceDomain: process.env.MICROCMS_SERVICE_DOMAIN,
  apiKey: process.env.MICROCMS_API_KEY,
  retry: true,
});

// 投稿一覧を取得。microCMS の既定の並びは管理画面の表示順なので、指定が無ければ公開日の新しい順にする
export const fetchBlogList = async (
  endpoint: string = 'blog',
  queries?: MicroCMSQueries,
  customRequestInit?: CustomRequestInit
) => {
  let response: MicroCMSListResponse<Blog> | undefined;

  try {
    response = await client.getList<Blog>({
      endpoint,
      queries: { orders: '-publishedAt', ...queries },
      customRequestInit,
    });
  } catch (error) {
    handleMicroCMSError(error);
  }

  return response;
};

// 投稿の詳細を取得
export const fetchBlogDetail = async (
  endpoint: string = 'blog',
  contentId: string,
  queries?: MicroCMSQueries,
  customRequestInit?: CustomRequestInit
) => {
  let response: Blog | undefined;

  try {
    response = await client.getListDetail<Blog>({
      endpoint,
      contentId,
      queries,
      customRequestInit,
    });
  } catch (error) {
    handleMicroCMSError(error);
  }

  return response;
};

/** `fetchBlogSummaryAll` が返す記事（集計に使う 4 項目だけ。ほかの項目は取得しない） */
export type BlogSummary = Pick<Blog, 'id' | 'category' | 'tag' | 'publishedAt'>;

/**
 * 全記事の id・カテゴリ・タグ・公開日だけを取得する（サイドメニューの集計と、一覧のページ数の計算に使う）。
 *
 * サイドメニュー（`AsideMenu`）は記事詳細・アーカイブ・カテゴリ・タグ別一覧のすべてのページで描画される。
 * React の `cache()` は 1 回のレンダリングの中でしか重複を除けないため、そのままではページの数だけ全件取得を
 * 繰り返し、ビルド中に microCMS のレート制限（429）に当たりうる。`unstable_cache` は結果を
 * Next.js のデータキャッシュに保存するので、ビルドの並列ワーカーやほかのページの再生成でも使い回せる。
 *
 * 有効期間はページの ISR（`revalidate = 3600`）に揃える。結果はデプロイをまたいで残るため、再デプロイの直後も
 * 最大で有効期間の分だけ古い集計になりうる。
 *
 * 失敗時の扱い:
 * - キャッシュが無いときは、失敗はキャッシュされずにそのまま投げられる（ビルドの失敗、またはエラー画面）
 * - 期限切れのキャッシュがあるときは、再取得に失敗しても Next.js が `console.error` に記録して古い集計を返す
 *
 * `handleMicroCMSError` は通さない。全件の集計は個別のページではないため、400 / 404（fields の誤りや
 * エンドポイントの設定ミス）を `notFound()` にすると、サイドメニューのある全ページが 404 になってしまう。
 */
export const fetchBlogSummaryAll = unstable_cache(
  async (): Promise<BlogSummary[]> =>
    client.getAllContents<BlogSummary>({
      endpoint: 'blog',
      queries: { fields: 'id,category,tag,publishedAt' },
    }),
  ['microcms-blog-summary-all'],
  { revalidate: 3600 }
);

/**
 * エンドポイントのコンテンツ ID をすべて取得する（記事詳細の `generateStaticParams` で使う）。
 *
 * 失敗したときは握りつぶさずにそのまま投げ、ビルドを失敗させる（記事詳細を 1 件も静的生成しないまま、
 * ビルドが成功しないように）。
 * ID の一覧は個別のページではないので、`fetchBlogSummaryAll` と同じく `handleMicroCMSError` は通さず、
 * 400 / 404 も `notFound()` にしない。
 */
export const fetchAllBlogId = async (endpoint: string = 'blog'): Promise<string[]> =>
  client.getAllContentIds({ endpoint });

/** タグ・カテゴリーのエンドポイント */
export type TaxonomyEndpoint = 'tags' | 'categories';

/** `fetchTaxonomyAll` が返すタグ・カテゴリー（一覧と名前の表示に使う 2 項目だけ） */
export type Taxonomy = { id: string; name: string };

/**
 * タグまたはカテゴリーの id と名前を、すべて取得する。
 *
 * タグ・カテゴリー別一覧（先頭と `page/[num]`）の名前（タイトル・パンくずリスト・OG 画像）と、`generateStaticParams` の
 * id の一覧に使う。ビルド中は複数のワーカー（基本的に CPU 数 − 1）が同時にページを生成するため、
 * ページごとに 1 件ずつ取得すると microCMS のレート制限（1 秒あたり 60 回）を超えうる。
 * `fetchBlogSummaryAll` と同じく `unstable_cache` に保存し、全ページで使い回す。引数（エンドポイント）はキャッシュのキーに含まれる。
 *
 * 失敗時の扱いと `handleMicroCMSError` を通さない理由は `fetchBlogSummaryAll` と同じ。
 * ドラフトモードでは `unstable_cache` が使われないため、呼ぶたびに全件を取得する（Next.js の仕様）。
 * 結果はデプロイをまたいで残るため、タグ・カテゴリーの名前の変更や削除は遅れて反映される。期限切れの値でページが
 * 再生成されると、そのページがさらに ISR の有効期間だけ残るため、最大でおよそ有効期間の 2 倍（約 2 時間）になる
 * （削除したものも、その間は 404 にならず、記事の無い空の一覧ページになる）。
 */
export const fetchTaxonomyAll = unstable_cache(
  async (endpoint: TaxonomyEndpoint): Promise<Taxonomy[]> =>
    client.getAllContents<Taxonomy>({ endpoint, queries: { fields: 'id,name' } }),
  ['microcms-taxonomy-all'],
  { revalidate: 3600 }
);

/**
 * タグまたはカテゴリーを 1 件、`fetchTaxonomyAll` のキャッシュから取り出す。
 *
 * キャッシュに無い id（キャッシュより後に作られたタグなど）のときだけ、microCMS から 1 件を直接取得する。
 * キャッシュだけで判定すると、新しいタグのページが最大 1 時間 404 になり、その 404 が ISR でキャッシュされるため。
 * 存在しない id なら、直接の取得で microCMS が 404 を返し、`handleMicroCMSError` が `notFound()` にする。
 * 一時的な障害（5xx・429）は投げ直す。全件の取得に失敗したときは、1 件ずつの取得に切り替えずにそのまま投げる
 * （障害時にリクエストを増やさないため）。
 *
 * `generateMetadata` と `Page` から同じ描画の中で呼ばれるため、React の `cache()` で重複を除く。
 */
export const fetchTaxonomy = cache(
  async (endpoint: TaxonomyEndpoint, id: string): Promise<Taxonomy> => {
    const cached = (await fetchTaxonomyAll(endpoint)).find((item) => item.id === id);
    if (cached) return cached;

    try {
      return await client.getListDetail<Taxonomy>({
        endpoint,
        contentId: id,
        queries: { fields: 'id,name' },
      });
    } catch (error) {
      return handleMicroCMSError(error);
    }
  }
);
