import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import ArticleCardList from '@/src/features/blog/components/ArticleCardList';
import ArticleDetail from '@/src/features/blog/components/ArticleDetail';

vi.mock('@/src/libs/microcms/blog', () => ({}));

const posts: BlogPost[] = ['a', 'b', 'c'].map((id) => ({
  id,
  title: `記事 ${id}`,
  content: '',
  category: [],
  tag: [],
  createdAt: '2026-01-01T00:00:00.000Z',
  publishedAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  url: '',
  eyecatch: {
    url: `https://images.microcms-assets.io/assets/${id}.png`,
    width: 1200,
    height: 630,
  },
}));

const imagesOf = (container: HTMLElement) =>
  [...container.querySelectorAll('img')].map((img) => [
    img.getAttribute('loading'),
    img.getAttribute('fetchpriority'),
  ]);

describe('一覧の画像の読み込み方', () => {
  it('ページの先頭の一覧では、最初に出る画像だけを優先して読み込む', () => {
    const { container } = render(<ArticleCardList contents={posts} aboveTheFold />);

    expect(imagesOf(container)).toEqual([
      ['eager', 'high'],
      ['lazy', null],
      ['lazy', null],
    ]);
  });

  it('最初の記事に画像が無ければ、次に画像のある記事を優先する', () => {
    const [first, ...rest] = posts;
    const { container } = render(
      <ArticleCardList contents={[{ ...first, eyecatch: undefined }, ...rest]} aboveTheFold />
    );

    expect(imagesOf(container)).toEqual([
      ['eager', 'high'],
      ['lazy', null],
    ]);
  });

  it('ページの途中の一覧では、すべて遅延読み込みにする', () => {
    const { container } = render(<ArticleCardList contents={posts} />);

    expect(imagesOf(container)).toEqual(posts.map(() => ['lazy', null]));
  });
});

describe('記事ページの画像の読み込み方', () => {
  it('カードと同じ URL の画像を使う（カードから広がる途中で読み込み直さない）', async () => {
    const [post] = posts;
    const card = render(<ArticleCardList contents={[post]} />);
    const detail = render(await ArticleDetail({ post: post as Blog }));

    const sourceOf = ({ container }: { container: HTMLElement }) => {
      const img = container.querySelector('img');
      return [img?.src, img?.srcset];
    };
    expect(sourceOf(detail)).toEqual(sourceOf(card));
  });

  it('一番上のアイキャッチを優先し、下の関連記事の画像は遅延読み込みにする', async () => {
    const [post, ...related] = posts;
    const { container } = render(await ArticleDetail({ post: { ...post, related } as Blog }));

    expect(imagesOf(container)).toEqual([
      ['eager', 'high'],
      ['lazy', null],
      ['lazy', null],
    ]);
  });
});
