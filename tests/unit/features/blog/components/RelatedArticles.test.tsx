import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import RelatedArticles from '@/src/features/blog/components/RelatedArticles';

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

vi.mock('next/image', () => ({
  // biome-ignore lint/performance/noImgElement: next/image のモック
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));

const post = (id: string, title: string): BlogPost => ({
  id,
  title,
  content: '<p>本文</p>',
  category: [],
  tag: [],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  publishedAt: '2026-01-01T00:00:00.000Z',
  revisedAt: '2026-01-01T00:00:00.000Z',
  url: '',
});

const hrefs = (region: HTMLElement) =>
  within(region)
    .getAllByRole('link')
    .map((link) => link.getAttribute('href'));

describe('RelatedArticles', () => {
  it('「関連記事」の見出しで名前の付いた節に、選んだ記事へのリンクを選んだ順に出す', () => {
    render(
      <RelatedArticles
        posts={[post('first', '一つ目の記事'), post('second', '二つ目の記事')]}
        currentId="current"
      />
    );

    const region = screen.getByRole('region', { name: '関連記事' });
    expect(within(region).getByRole('heading', { level: 2, name: '関連記事' })).toBeTruthy();
    expect(hrefs(region)).toEqual(['/blog/first/', '/blog/second/']);
    expect(within(region).getByRole('heading', { level: 3, name: '一つ目の記事' })).toBeTruthy();
  });

  it('表示中の記事自身が選ばれていても出さない', () => {
    render(
      <RelatedArticles
        posts={[post('current', '表示中の記事'), post('other', 'ほかの記事')]}
        currentId="current"
      />
    );

    expect(hrefs(screen.getByRole('region', { name: '関連記事' }))).toEqual(['/blog/other/']);
  });

  it('表示中の記事自身だけが選ばれているときは何も出さない', () => {
    const { container } = render(
      <RelatedArticles posts={[post('current', '表示中の記事')]} currentId="current" />
    );
    expect(container.firstChild).toBeNull();
  });

  it('関連記事が未選択（[]）なら何も出さない', () => {
    const { container } = render(<RelatedArticles posts={[]} currentId="current" />);
    expect(container.firstChild).toBeNull();
  });

  it('related のキーが無い（フィールドを追加する前の記事）なら何も出さない', () => {
    const { container } = render(<RelatedArticles posts={undefined} currentId="current" />);
    expect(container.firstChild).toBeNull();
  });
});
