import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import Pagination from '@/src/features/blog/components/Pagination';

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

describe('Pagination', () => {
  it('totalCount が 0 の場合は何も表示しない', () => {
    const { container } = render(
      <Pagination pager={{ totalCount: 0, limit: 10 }} />
    );
    expect(container.firstChild).toBeNull();
  });

  it('1ページ分のみの場合は nav を表示する', () => {
    const { container } = render(<Pagination pager={{ totalCount: 5, limit: 10 }} />);
    expect(screen.getByRole('navigation')).toBeTruthy();
    expect(container.querySelector('[aria-current="page"]')?.textContent).toBe('1ページ目');
  });

  it('現在のページはリンクではなく div で表示される', () => {
    const { container } = render(
      <Pagination pager={{ totalCount: 30, limit: 10, currentPage: 2 }} />
    );
    const currentPage = container.querySelector('[aria-current="page"]');
    expect(currentPage?.textContent).toBe('2ページ目');
    expect(currentPage?.tagName).toBe('DIV');
    expect(currentPage?.closest('a')).toBeNull();
  });

  it('現在ページ以外はリンクで表示される', () => {
    render(<Pagination pager={{ totalCount: 30, limit: 10, currentPage: 1 }} />);
    const page2 = screen.getByRole('link', { name: '2ページ目' });
    expect(page2.getAttribute('href')).toBe('/blog/?page=2');
  });

  it('currentPage <= 3 の場合は先頭省略記号が表示されない', () => {
    // totalCount=100, limit=10 -> 10ページ
    // currentPage=3: firstPageNumber は空, lastPageNumber(3+2=5 < 10)は表示
    render(<Pagination pager={{ totalCount: 100, limit: 10, currentPage: 3 }} />);
    const omits = screen.getAllByText('...');
    expect(omits.length).toBe(1); // 末尾のみ
  });

  it('currentPage > 3 の場合は先頭ページ+省略記号が表示される', () => {
    // currentPage=5: firstPageNumber 表示, lastPageNumber(5+2=7 < 10)も表示
    render(<Pagination pager={{ totalCount: 100, limit: 10, currentPage: 5 }} />);
    const page1Link = screen.getByRole('link', { name: '1ページ目' });
    expect(page1Link.getAttribute('href')).toBe('/blog/');
    expect(screen.getAllByText('...').length).toBe(2);
  });

  it('currentPage + 2 < 全ページ数 の場合は末尾ページ+省略記号が表示される', () => {
    // currentPage=5, 10ページ: 5+2=7 < 10 -> 表示
    render(<Pagination pager={{ totalCount: 100, limit: 10, currentPage: 5 }} />);
    const lastLink = screen.getByRole('link', { name: '10ページ目' });
    expect(lastLink.getAttribute('href')).toBe('/blog/?page=10');
  });

  it('currentPage + 2 >= 全ページ数 の場合は末尾省略記号が表示されない', () => {
    // currentPage=9, 10ページ: 9+2=11 >= 10 -> 非表示
    render(<Pagination pager={{ totalCount: 100, limit: 10, currentPage: 9 }} />);
    const omits = screen.getAllByText('...');
    expect(omits.length).toBe(1); // 先頭のみ
  });

  it('type.slug が指定された場合はカテゴリパスで URL が生成される', () => {
    render(
      <Pagination
        pager={{ totalCount: 20, limit: 10, currentPage: 1 }}
        type={{ slug: 'categories', id: 'cat-1' }}
      />
    );
    const link = screen.getByRole('link', { name: '2ページ目' });
    expect(link.getAttribute('href')).toBe('/blog/categories/cat-1/page/2/');
  });

  it.each([
    ['tags', 'react'],
    ['categories', 'frontend'],
    ['archive', '2024'],
  ] as const)(
    '%s の一覧では、1 ページ目は一覧の先頭、それ以外は末尾が / の page/N/ を指す',
    (slug, id) => {
      // 10 ページ中の 5 ページ目: 1・3・4・6・7・10 がリンクになる
      render(
        <Pagination pager={{ totalCount: 100, limit: 10, currentPage: 5 }} type={{ slug, id }} />
      );
      expect(screen.getByRole('link', { name: '1ページ目' }).getAttribute('href')).toBe(
        `/blog/${slug}/${id}/`
      );
      expect(screen.getByRole('link', { name: '4ページ目' }).getAttribute('href')).toBe(
        `/blog/${slug}/${id}/page/4/`
      );
      expect(screen.getByRole('link', { name: '10ページ目' }).getAttribute('href')).toBe(
        `/blog/${slug}/${id}/page/10/`
      );
    }
  );

  it('type が未指定の場合は、転送用の /blog/page/N/ ではなく統合した一覧の URL を指す', () => {
    render(<Pagination pager={{ totalCount: 30, limit: 10, currentPage: 2 }} />);
    expect(screen.getByRole('link', { name: '1ページ目' }).getAttribute('href')).toBe('/blog/');
    expect(screen.getByRole('link', { name: '3ページ目' }).getAttribute('href')).toBe('/blog/?page=3');
  });

  it('onPageChangeが渡された場合はbuttonが描画されクリックでコールバックが呼ばれる', () => {
    const onPageChange = vi.fn();
    render(
      <Pagination
        pager={{ totalCount: 30, limit: 10, currentPage: 1 }}
        onPageChange={onPageChange}
      />
    );
    const page2Button = screen.getByRole('button', { name: '2ページ目' });
    fireEvent.click(page2Button);
    expect(onPageChange).toHaveBeenCalledWith(2);
  });

  it('onPageChangeが渡された場合は現在ページ以外にLinkが描画されない', () => {
    const onPageChange = vi.fn();
    render(
      <Pagination
        pager={{ totalCount: 30, limit: 10, currentPage: 1 }}
        onPageChange={onPageChange}
      />
    );
    expect(screen.queryByRole('link', { name: '2ページ目' })).toBeNull();
  });

  describe('アクセシビリティ', () => {
    it('nav を「ページ送り」という名前で区別できる', () => {
      render(<Pagination pager={{ totalCount: 30, limit: 10, currentPage: 1 }} />);
      expect(screen.getByRole('navigation', { name: 'ページ送り' })).toBeTruthy();
    });

    it.each([
      ['リンク', undefined],
      ['ボタン', vi.fn()],
    ])('%s のページ送りでは、今のページにだけ aria-current="page" が付く', (_, onPageChange) => {
      const { container } = render(
        <Pagination
          pager={{ totalCount: 50, limit: 10, currentPage: 2 }}
          onPageChange={onPageChange}
        />
      );

      const current = container.querySelectorAll('[aria-current]');
      expect(current).toHaveLength(1);
      expect(current[0]?.getAttribute('aria-current')).toBe('page');
      expect(current[0]?.textContent).toBe('2ページ目');
    });

    it('省略記号の ... は li ごと読み上げない（aria-hidden）', () => {
      render(<Pagination pager={{ totalCount: 100, limit: 10, currentPage: 5 }} />);
      const omits = screen.getAllByText('...');
      expect(omits).toHaveLength(2);
      for (const omit of omits) {
        expect(omit.closest('li')?.getAttribute('aria-hidden')).toBe('true');
      }

      // 支援技術から見えるリスト項目は、1・3〜7・10 の 7 件だけ（省略記号の 2 件は含まない）
      expect(screen.getAllByRole('listitem')).toHaveLength(7);
    });

    it('今のページの li に、ページ番号がそのまま class 名として付かない', () => {
      const { container } = render(
        <Pagination pager={{ totalCount: 50, limit: 10, currentPage: 2 }} />
      );
      for (const li of container.querySelectorAll('li')) {
        expect([...li.classList].some((name) => /^\d+$/.test(name))).toBe(false);
      }
    });

    it.each([
      ['リンク', undefined],
      ['ボタン', vi.fn()],
    ])(
      '%s のページ番号は「N ページ目」と読み上げられ、見た目は数字だけ（「ページ目」は .sr-only）',
      (_, onPageChange) => {
        const { container } = render(
          <Pagination
            pager={{ totalCount: 50, limit: 10, currentPage: 2 }}
            onPageChange={onPageChange}
          />
        );
        const role = onPageChange ? 'button' : 'link';
        expect(screen.getByRole(role, { name: '3ページ目' })).toBeTruthy();
        expect(screen.queryByRole(role, { name: '3' })).toBeNull();

        // 今のページ（div）も同じく「2ページ目」と読ませる
        expect(container.querySelector('[aria-current="page"]')?.textContent).toBe('2ページ目');

        // 「ページ目」は視覚的に隠すだけで、見た目は数字のまま
        const hidden = container.querySelectorAll('.sr-only');
        expect(hidden.length).toBeGreaterThan(0);
        for (const span of hidden) expect(span.textContent).toBe('ページ目');
      }
    );
  });
});
