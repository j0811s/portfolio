import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, StrictMode } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import SearchExperience from '@/src/features/blog/components/SearchExperience';

vi.mock('@fortawesome/react-fontawesome', () => ({
  FontAwesomeIcon: () => null,
}));

vi.mock('@/src/components', () => ({
  SectionTitle: ({
    title,
    ref,
    tabIndex,
  }: {
    title: string;
    ref?: React.Ref<HTMLHeadingElement>;
    tabIndex?: number;
  }) => (
    <h1 ref={ref} tabIndex={tabIndex}>
      {title}
    </h1>
  ),
}));

vi.mock('@/src/features/blog/components/ArticleCardList', () => ({
  default: ({
    contents,
    emptyMessage,
  }: {
    contents: { id: string; title: string }[];
    emptyMessage?: string;
  }) => (
    <div>
      {contents.map((c) => (
        <div key={c.id}>{c.title}</div>
      ))}
      {contents.length < 1 && emptyMessage && <p>{emptyMessage}</p>}
    </div>
  ),
}));

vi.mock('@/src/features/blog/components/Pagination', () => ({
  default: ({
    pager,
    onPageChange,
  }: {
    pager: { totalCount: number; limit: number; currentPage?: number };
    onPageChange?: (page: number) => void;
  }) => {
    const pageCount = Math.ceil(pager.totalCount / pager.limit);
    if (pageCount < 2) {
      return null;
    }
    return (
      <nav>
        {Array.from({ length: pageCount }, (_, i) => i + 1).map((p) => (
          <button key={p} type="button" onClick={() => onPageChange?.(p)}>
            {p}
          </button>
        ))}
      </nav>
    );
  },
}));

const mockFetch = vi.fn();
globalThis.fetch = mockFetch;

const createBlogPost = (overrides: Partial<BlogPost> = {}): BlogPost => ({
  id: 'post-1',
  title: 'テスト記事',
  content: '<p>本文</p>',
  category: [],
  tag: [],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  url: 'https://example.com/eyecatch.png',
  ...overrides,
});

const flush = async () => {
  await vi.advanceTimersByTimeAsync(300);
  await vi.advanceTimersByTimeAsync(0);
  await vi.advanceTimersByTimeAsync(0);
};

describe('SearchExperience', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    mockFetch.mockReset();
    mockFetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ contents: [], totalCount: 0 }),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('初期表示はinitialContents/initialTotalCountと一致する', () => {
    render(
      <SearchExperience
        initialKeyword="Next.js"
        initialPage={1}
        initialContents={[createBlogPost({ title: '初期記事' })]}
        initialTotalCount={1}
      />
    );
    expect(screen.getByText('初期記事')).toBeTruthy();
    expect(screen.getByRole('heading', { name: /Next\.js/ })).toBeTruthy();
  });

  it('キーワードなしで0件の場合は「記事が見つかりませんでした。」が表示される', () => {
    render(
      <SearchExperience
        initialKeyword=""
        initialPage={1}
        initialContents={[]}
        initialTotalCount={0}
      />
    );
    expect(screen.getByText('記事が見つかりませんでした。')).toBeTruthy();
  });

  it('入力後300ms経過で正しいクエリを付けてfetchが呼ばれる', async () => {
    render(
      <SearchExperience
        initialKeyword=""
        initialPage={1}
        initialContents={[]}
        initialTotalCount={0}
      />
    );
    fireEvent.change(screen.getByPlaceholderText('キーワードで検索'), {
      target: { value: 'Hono' },
    });

    expect(mockFetch).not.toHaveBeenCalled();

    await flush();

    expect(mockFetch).toHaveBeenCalledWith('/api/blog?q=Hono&limit=12', expect.anything());
  });

  it('入力してすぐ Enter で送ると、待たずに 1 回だけ検索し、待ち時間のあとに同じ検索を重ねない', async () => {
    render(
      <SearchExperience
        initialKeyword=""
        initialPage={1}
        initialContents={[]}
        initialTotalCount={0}
      />
    );
    const input = screen.getByPlaceholderText('キーワードで検索');
    fireEvent.change(input, { target: { value: 'Hono' } });
    fireEvent.submit(input.closest('form') as HTMLFormElement);

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledWith('/api/blog?q=Hono&limit=12', expect.anything());

    await flush();

    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('fetch結果でcontents/totalCountが更新される', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          contents: [createBlogPost({ id: 'post-2', title: '新しい記事' })],
          totalCount: 1,
        }),
    });
    render(
      <SearchExperience
        initialKeyword=""
        initialPage={1}
        initialContents={[]}
        initialTotalCount={0}
      />
    );
    fireEvent.change(screen.getByPlaceholderText('キーワードで検索'), {
      target: { value: 'Hono' },
    });

    await flush();

    expect(screen.getByText('新しい記事')).toBeTruthy();
    expect(screen.getByRole('heading', { name: /Hono.*：1件/ })).toBeTruthy();
  });

  it('入力を空にするとqなしでfetchし見出しが「投稿」に戻る', async () => {
    const replaceStateSpy = vi.spyOn(window.history, 'replaceState');
    render(
      <SearchExperience
        initialKeyword="Next.js"
        initialPage={1}
        initialContents={[createBlogPost()]}
        initialTotalCount={1}
      />
    );
    fireEvent.change(screen.getByPlaceholderText('キーワードで検索'), {
      target: { value: '' },
    });

    await flush();

    expect(mockFetch).toHaveBeenCalledWith('/api/blog?limit=12', expect.anything());
    expect(screen.getByRole('heading', { name: '投稿' })).toBeTruthy();
    expect(replaceStateSpy).toHaveBeenCalledWith(null, '', '/blog/');
  });

  it('fetch失敗時は直前の結果を保持したままエラーメッセージが表示される', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mockFetch.mockRejectedValue(new Error('network error'));
    render(
      <SearchExperience
        initialKeyword="Next.js"
        initialPage={1}
        initialContents={[createBlogPost({ title: '保持される記事' })]}
        initialTotalCount={1}
      />
    );
    fireEvent.change(screen.getByPlaceholderText('キーワードで検索'), {
      target: { value: 'Hono' },
    });

    await flush();

    expect(screen.getByText('保持される記事')).toBeTruthy();
    expect(screen.getByText('検索に失敗しました。')).toBeTruthy();
    // 原因を後から追えるようコンソールに残す
    expect(warnSpy).toHaveBeenCalledWith(
      '[SearchExperience] /api/blog の取得に失敗しました',
      expect.any(Error)
    );
  });

  it('fetchがHTTPエラーを返した場合も直前の結果を保持したままエラーメッセージが表示される', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    mockFetch.mockResolvedValue({
      ok: false,
      status: 404,
      json: () => Promise.resolve({ error: 'Not found' }),
    });
    render(
      <SearchExperience
        initialKeyword="Next.js"
        initialPage={1}
        initialContents={[createBlogPost({ title: '保持される記事' })]}
        initialTotalCount={1}
      />
    );
    fireEvent.change(screen.getByPlaceholderText('キーワードで検索'), {
      target: { value: 'Hono' },
    });

    await flush();

    expect(screen.getByText('保持される記事')).toBeTruthy();
    expect(screen.getByText('検索に失敗しました。')).toBeTruthy();
  });

  describe('ログインが切れて /api/blog が 401 を返したとき', () => {
    const unauthorizedResponse = {
      ok: false,
      status: 401,
      json: () => Promise.resolve({ error: 'Unauthorized' }),
    };
    const message = 'ログイン状態を確認できませんでした。ログインし直してください。';

    /** ログインリンクの href から、ログイン画面（LoginForm）が読む callbackUrl を取り出す */
    const callbackUrlOf = (link: HTMLElement) => {
      const url = new URL(link.getAttribute('href') ?? '', 'http://localhost');
      expect(url.pathname).toBe('/auth');
      return url.searchParams.get('callbackUrl');
    };

    it('再ログインを促すメッセージと、今の検索条件に戻る callbackUrl 付きのログインリンクを status の中に出す', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const replaceStateSpy = vi.spyOn(window.history, 'replaceState');
      mockFetch.mockResolvedValue(unauthorizedResponse);
      render(
        <SearchExperience
          initialKeyword="Next.js"
          initialPage={1}
          initialContents={[createBlogPost({ title: '保持される記事' })]}
          initialTotalCount={1}
        />
      );
      fireEvent.change(screen.getByPlaceholderText('キーワードで検索'), {
        target: { value: 'Hono 入門' },
      });

      await flush();

      const status = screen.getByRole('status');
      expect(within(status).getByText(message, { exact: false })).toBeTruthy();
      const callbackUrl = callbackUrlOf(within(status).getByRole('link', { name: 'ログインページへ' }));
      // アドレスバーの URL と同じ。戻った先で同じキーワードの検索になる
      expect(callbackUrl).toBe('/blog/?q=Hono+%E5%85%A5%E9%96%80');
      expect(replaceStateSpy).toHaveBeenLastCalledWith(null, '', callbackUrl);
      expect(new URL(callbackUrl ?? '', 'http://localhost').searchParams.get('q')).toBe('Hono 入門');

      expect(screen.queryByText('検索に失敗しました。')).toBeNull();
      expect(screen.getByText('保持される記事')).toBeTruthy();
      // 読み込み中の表示は止める
      expect(document.querySelector('[data-fetching]')?.getAttribute('data-fetching')).toBe('false');
      // ログイン切れは想定内の状態なのでコンソールには残さない
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it('ページ送りで 401 になったときは、callbackUrl にキーワードとページ番号の両方を含める', async () => {
      mockFetch.mockResolvedValue(unauthorizedResponse);
      render(
        <SearchExperience
          initialKeyword="React"
          initialPage={1}
          initialContents={[createBlogPost()]}
          initialTotalCount={20}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: '2' }));
      await vi.advanceTimersByTimeAsync(0);
      await vi.advanceTimersByTimeAsync(0);

      expect(callbackUrlOf(screen.getByRole('link', { name: 'ログインページへ' }))).toBe(
        '/blog/?q=React&page=2'
      );
    });

    it('401 のあとの検索が成功すると、再ログインのメッセージは消える', async () => {
      mockFetch.mockResolvedValueOnce(unauthorizedResponse);
      render(
        <SearchExperience
          initialKeyword=""
          initialPage={1}
          initialContents={[]}
          initialTotalCount={0}
        />
      );
      fireEvent.change(screen.getByPlaceholderText('キーワードで検索'), {
        target: { value: 'Hono' },
      });
      await flush();
      expect(screen.getByRole('link', { name: 'ログインページへ' })).toBeTruthy();

      fireEvent.change(screen.getByPlaceholderText('キーワードで検索'), {
        target: { value: 'React' },
      });
      await flush();

      expect(screen.queryByRole('link', { name: 'ログインページへ' })).toBeNull();
      expect(screen.queryByText(message, { exact: false })).toBeNull();
    });

    it('401 のあとに 401 以外で失敗すると、「検索に失敗しました。」だけに切り替わる', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      mockFetch.mockResolvedValueOnce(unauthorizedResponse).mockResolvedValueOnce({
        ok: false,
        status: 502,
        json: () => Promise.resolve({ error: 'Failed to fetch' }),
      });
      render(
        <SearchExperience
          initialKeyword=""
          initialPage={1}
          initialContents={[]}
          initialTotalCount={0}
        />
      );
      fireEvent.change(screen.getByPlaceholderText('キーワードで検索'), {
        target: { value: 'Hono' },
      });
      await flush();
      fireEvent.change(screen.getByPlaceholderText('キーワードで検索'), {
        target: { value: 'React' },
      });
      await flush();

      expect(screen.getByText('検索に失敗しました。')).toBeTruthy();
      expect(screen.queryByRole('link', { name: 'ログインページへ' })).toBeNull();
    });
  });

  it('連続入力時は、前の検索の応答が後から届いても新しい検索の結果のままで、失敗も表示しない', async () => {
    let resolveFirst: (value: unknown) => void = () => {};
    mockFetch.mockImplementationOnce(
      (_url: string, { signal }: { signal: AbortSignal }) =>
        new Promise((resolve, reject) => {
          resolveFirst = resolve;
          signal.addEventListener('abort', () =>
            reject(new DOMException('The operation was aborted.', 'AbortError'))
          );
        })
    );
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({
          contents: [createBlogPost({ id: 'new', title: '新しい結果' })],
          totalCount: 1,
        }),
    });
    render(
      <SearchExperience
        initialKeyword=""
        initialPage={1}
        initialContents={[]}
        initialTotalCount={0}
      />
    );
    const input = screen.getByPlaceholderText('キーワードで検索');

    fireEvent.change(input, { target: { value: 'H' } });
    await flush();
    fireEvent.change(input, { target: { value: 'Ho' } });
    await flush();

    resolveFirst({
      ok: true,
      json: () =>
        Promise.resolve({
          contents: [createBlogPost({ id: 'old', title: '古い結果' })],
          totalCount: 1,
        }),
    });
    await flush();

    expect(screen.getByText('新しい結果')).toBeTruthy();
    expect(screen.queryByText('古い結果')).toBeNull();
    expect(screen.queryByText('検索に失敗しました。')).toBeNull();
  });

  it('リセットボタンをクリックするとキーワードがクリアされ一覧に戻る', async () => {
    render(
      <SearchExperience
        initialKeyword="Next.js"
        initialPage={1}
        initialContents={[createBlogPost()]}
        initialTotalCount={1}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));

    expect((screen.getByPlaceholderText('キーワードで検索') as HTMLInputElement).value).toBe('');
    expect(mockFetch).toHaveBeenCalledWith('/api/blog?limit=12', expect.anything());
  });

  it('リセットボタンをデバウンス発火前にクリックすると保留中の検索の代わりに即座にクリアされる', async () => {
    render(
      <SearchExperience
        initialKeyword=""
        initialPage={1}
        initialContents={[]}
        initialTotalCount={0}
      />
    );

    fireEvent.change(screen.getByPlaceholderText('キーワードで検索'), {
      target: { value: 'Hono' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledWith('/api/blog?limit=12', expect.anything());

    await flush();

    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('StrictMode下でマウントしてもキーワード未変更ならfetchが呼ばれない', async () => {
    render(
      <StrictMode>
        <SearchExperience
          initialKeyword="Next.js"
          initialPage={1}
          initialContents={[createBlogPost()]}
          initialTotalCount={1}
        />
      </StrictMode>
    );

    await flush();

    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('ページ番号クリックで正しいoffset付きURLをfetchしURLに?page=が反映される', () => {
    const replaceStateSpy = vi.spyOn(window.history, 'replaceState');
    render(
      <SearchExperience
        initialKeyword=""
        initialPage={1}
        initialContents={[createBlogPost()]}
        initialTotalCount={20}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: '2' }));

    expect(mockFetch).toHaveBeenCalledWith('/api/blog?limit=12&offset=12', expect.anything());
    expect(replaceStateSpy).toHaveBeenCalledWith(null, '', '/blog/?page=2');
  });

  it('ページ番号クリックでスクロール位置がトップにリセットされる', () => {
    const scrollToSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    render(
      <SearchExperience
        initialKeyword=""
        initialPage={1}
        initialContents={[createBlogPost()]}
        initialTotalCount={20}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: '2' }));

    expect(scrollToSpy).toHaveBeenCalledWith({ top: 0 });
  });

  it('キーワード変更でページが1にリセットされる', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ contents: [createBlogPost()], totalCount: 20 }),
    });
    const { container } = render(
      <SearchExperience
        initialKeyword=""
        initialPage={3}
        initialContents={[createBlogPost()]}
        initialTotalCount={40}
      />
    );
    const status = container.querySelector('[aria-live="polite"]');
    expect(status?.textContent).toBe('3ページ目・40件の記事');

    fireEvent.change(screen.getByPlaceholderText('キーワードで検索'), {
      target: { value: 'Hono' },
    });

    await flush();

    expect(mockFetch).toHaveBeenCalledWith('/api/blog?q=Hono&limit=12', expect.anything());
    expect(status?.textContent).toBe('20件の記事');
  });

  it('デバウンスの待ち時間中に前の検索結果が届いて再レンダーされても、次の検索は実行される', async () => {
    // 1 回目の検索のレスポンスを、2 回目の入力の待ち時間中に返すため手動で解決する
    let resolveFirst: (value: unknown) => void = () => {};
    mockFetch.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFirst = resolve;
        })
    );

    // initialPage は 1 にする（setPage(1) で再レンダーが起きない条件で、検索結果による再レンダーだけを確かめる。
    // setPage(1) による再レンダーは「キーワード変更でページが1にリセットされる」で確かめている）
    render(
      <SearchExperience
        initialKeyword=""
        initialPage={1}
        initialContents={[]}
        initialTotalCount={0}
      />
    );
    const input = screen.getByPlaceholderText('キーワードで検索');

    fireEvent.change(input, { target: { value: 'Next' } });
    await vi.advanceTimersByTimeAsync(300);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    fireEvent.change(input, { target: { value: 'Next React' } });
    await vi.advanceTimersByTimeAsync(100);
    // 待ち時間の途中で 1 回目の結果が届き、setContents などで再レンダーされる
    resolveFirst({
      ok: true,
      json: () => Promise.resolve({ contents: [createBlogPost()], totalCount: 1 }),
    });
    // fetch → res.json() → then の Promise の連鎖を進める（時間は進めない）
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(0);
    expect(screen.getByText('テスト記事')).toBeTruthy();

    await vi.advanceTimersByTimeAsync(200);

    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(mockFetch).toHaveBeenLastCalledWith(
      '/api/blog?q=Next+React&limit=12',
      expect.anything()
    );
  });

  it('300ms 以内の連続入力では、最後の入力から 300ms 後に最後の値で 1 回だけ検索する', async () => {
    render(
      <SearchExperience
        initialKeyword=""
        initialPage={1}
        initialContents={[]}
        initialTotalCount={0}
      />
    );
    const input = screen.getByPlaceholderText('キーワードで検索');

    fireEvent.change(input, { target: { value: 'H' } });
    await vi.advanceTimersByTimeAsync(100);
    fireEvent.change(input, { target: { value: 'Ho' } });
    await vi.advanceTimersByTimeAsync(100);
    fireEvent.change(input, { target: { value: 'Hon' } });

    await vi.advanceTimersByTimeAsync(299);
    expect(mockFetch).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledWith('/api/blog?q=Hon&limit=12', expect.anything());
  });

  it('StrictMode 下でもキーワードを変えたときの検索は 1 回だけ', async () => {
    render(
      <StrictMode>
        <SearchExperience
          initialKeyword=""
          initialPage={1}
          initialContents={[]}
          initialTotalCount={0}
        />
      </StrictMode>
    );

    fireEvent.change(screen.getByPlaceholderText('キーワードで検索'), {
      target: { value: 'Hono' },
    });
    await flush();

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledWith('/api/blog?q=Hono&limit=12', expect.anything());
  });

  describe('フォーカス', () => {
    it('ページ番号のボタンを押すと、押したボタンは消えるので、先頭の見出しにフォーカスを移す', () => {
      render(
        <SearchExperience
          initialKeyword=""
          initialPage={1}
          initialContents={[createBlogPost()]}
          initialTotalCount={30}
        />
      );
      const page2 = screen.getByRole('button', { name: '2' });
      page2.focus();

      fireEvent.click(page2);

      expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
    });

    it('見出しは Tab でたどる対象には入らない（tabIndex=-1）', () => {
      render(
        <SearchExperience
          initialKeyword=""
          initialPage={1}
          initialContents={[]}
          initialTotalCount={0}
        />
      );
      expect(screen.getByRole('heading', { level: 1 }).getAttribute('tabindex')).toBe('-1');
    });

    it('キーワードの入力で検索しても、入力中の検索欄からフォーカスを動かさない', async () => {
      render(
        <SearchExperience
          initialKeyword=""
          initialPage={2}
          initialContents={[createBlogPost()]}
          initialTotalCount={30}
        />
      );
      const input = screen.getByPlaceholderText('キーワードで検索');
      input.focus();

      fireEvent.change(input, { target: { value: 'Hono' } });
      await flush();

      expect(mockFetch).toHaveBeenCalled();
      expect(document.activeElement).toBe(input);
    });
  });

  // 検索欄はサーバーで描画されるため、ハイドレーションが終わる前に入力できる（遅い端末や、
  // 重いスクリプトの読み込みでハイドレーションが遅れたとき）。React はハイドレーション時に
  // DOM の値をそのまま残すが onChange は呼ばないため、以前は入力が表示されたまま検索されなかった
  it('ハイドレーション前に入力された文字でも、ハイドレーション後に検索する', async () => {
    const element = (
      <SearchExperience
        initialKeyword=""
        initialPage={1}
        initialContents={[createBlogPost({ title: '初期記事' })]}
        initialTotalCount={1}
      />
    );
    const container = document.createElement('div');
    container.innerHTML = renderToString(element);
    document.body.appendChild(container);
    const input = container.querySelector<HTMLInputElement>('input[type="search"]');
    if (!input) throw new Error('検索欄が無い');
    input.value = 'Next.js';

    const root = await act(async () => hydrateRoot(container, element));
    await flush();

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const url = new URL(mockFetch.mock.calls[0][0], 'http://localhost');
    expect(url.searchParams.get('q')).toBe('Next.js');
    expect(within(container).getByRole('heading', { name: /「Next\.js」の検索結果/ })).toBeTruthy();

    act(() => root.unmount());
    container.remove();
  });
});
