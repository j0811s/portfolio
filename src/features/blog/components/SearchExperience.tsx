'use client';

import styles from '@/src/features/blog/styles/SearchExperience.module.css';
import searchFormStyles from '@/src/features/blog/styles/SearchForm.module.css';
import ArticleCardList from '@/src/features/blog/components/ArticleCardList';
import Pagination from '@/src/features/blog/components/Pagination';
import { SectionTitle } from '@/src/components';
import { LIMIT } from '@/src/constants/blog';
import { faSearch, faXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import Link from 'next/link';
import { useEffect, useEffectEvent, useRef, useState } from 'react';

/**
 * 検索の失敗の種類。`unauthorized` は `/api/blog` が 401 を返したとき（ログインの期限切れ・別タブでのログアウトなど）で、
 * 再ログインを促す。それ以外の失敗（4xx・5xx・通信エラー）は `failed`
 */
type SearchError = { kind: 'failed' } | { kind: 'unauthorized'; loginHref: string };

/** `/api/blog` が 401 を返したことを表す。catch で `failed` と区別するために使う */
class UnauthorizedError extends Error {
  override name = 'UnauthorizedError';
}

type Props = {
  initialKeyword: string;
  initialPage: number;
  initialContents: BlogPost[];
  initialTotalCount: number;
};

export default function SearchExperience({
  initialKeyword,
  initialPage,
  initialContents,
  initialTotalCount,
}: Props) {
  const [keyword, setKeyword] = useState(initialKeyword);
  const [page, setPage] = useState(initialPage);
  const [contents, setContents] = useState(initialContents);
  const [totalCount, setTotalCount] = useState(initialTotalCount);
  const [isFetching, setIsFetching] = useState(false);
  const [searchError, setSearchError] = useState<SearchError | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const abortControllerRef = useRef<AbortController | undefined>(undefined);
  const previousKeywordRef = useRef(initialKeyword);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const runSearch = (value: string, targetPage: number) => {
    const trimmed = value.trim();
    const offset = (targetPage - 1) * LIMIT;

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsFetching(true);
    setSearchError(null);

    const urlParams = new URLSearchParams();
    if (trimmed) {
      urlParams.set('q', trimmed);
    }
    if (targetPage > 1) {
      urlParams.set('page', String(targetPage));
    }
    const queryString = urlParams.toString();
    const pageUrl = queryString ? `/blog/?${queryString}` : '/blog/';

    const apiParams = new URLSearchParams();
    if (trimmed) {
      apiParams.set('q', trimmed);
    }
    apiParams.set('limit', String(LIMIT));
    if (offset > 0) {
      apiParams.set('offset', String(offset));
    }

    fetch(`/api/blog?${apiParams.toString()}`, { signal: controller.signal })
      .then((res) => {
        if (res.status === 401) {
          throw new UnauthorizedError('/api/blog responded 401');
        }
        if (!res.ok) {
          throw new Error(`/api/blog responded ${res.status}`);
        }
        return res.json();
      })
      .then((data: { contents: BlogPost[]; totalCount: number }) => {
        setContents(data.contents);
        setTotalCount(data.totalCount);
        setIsFetching(false);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        setIsFetching(false);
        if (error instanceof UnauthorizedError) {
          // 再ログイン後に同じ検索条件の一覧へ戻れるよう、今の URL を callbackUrl に渡す
          // （proxy.ts が未ログインのリダイレクトで付けるものと同じ、パス＋クエリの形）
          setSearchError({
            kind: 'unauthorized',
            loginHref: `/auth?callbackUrl=${encodeURIComponent(pageUrl)}`,
          });
          return;
        }
        // 原因（400・404・502・通信エラーなど）を後から追えるよう残す。検索語は含めない
        // （Error のメッセージは `/api/blog responded <status>` の形）
        console.warn('[SearchExperience] /api/blog の取得に失敗しました', error);
        setSearchError({ kind: 'failed' });
      });

    window.history.replaceState(null, '', pageUrl);
  };

  // デバウンス後の検索は Effect Event で呼ぶ。runSearch はレンダーごとに作り直されるため、
  // 下の effect の依存配列に入れると、待ち時間中の再レンダーでクリーンアップがタイマーを消し、
  // 再実行された effect はキーワードのガードで return して検索が実行されなくなる
  const runDebouncedSearch = useEffectEvent((value: string) => {
    runSearch(value, 1);
  });

  // 検索欄はサーバーで描画されるため、ハイドレーションが終わる前にも入力できる（遅い端末や、
  // 重いスクリプトの読み込みでハイドレーションが遅れたとき）。React はハイドレーション時に DOM の値を
  // 残すが onChange は呼ばないため、そのままでは入力が表示されたまま検索されない。
  // マウント時に DOM の値を state に移し、下の effect でいつもどおりデバウンスして検索する
  useEffect(() => {
    const value = inputRef.current?.value;
    if (value !== undefined && value !== previousKeywordRef.current) {
      setKeyword(value);
    }
  }, []);

  useEffect(() => {
    // previousKeywordRef (not a boolean flag) makes this guard idempotent under React
    // StrictMode's dev-mode double-invoked effects — see the StrictMode bugfix in this
    // branch's history for what breaks if this becomes a one-shot isFirstRender check.
    if (keyword === previousKeywordRef.current) {
      return;
    }
    previousKeywordRef.current = keyword;
    setPage(1);

    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    timerRef.current = setTimeout(() => {
      runDebouncedSearch(keyword);
    }, 300);

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, [keyword]);

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    setPage(1);
    runSearch(keyword, 1);
  };

  const handleReset = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    previousKeywordRef.current = '';
    setKeyword('');
    setPage(1);
    runSearch('', 1);
  };

  const handlePageChange = (newPage: number) => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    setPage(newPage);
    window.scrollTo({ top: 0 });
    // 押したページ番号のボタンは「今のページ」の div に置き換わって消え、フォーカスが body に戻るため、
    // スクロール先と同じ先頭の見出しへ移す（ページ番号の変化は aria-live が読み上げる）
    // スクロールは直前の scrollTo に任せる（focus() によるスクロールと競合させない）
    headingRef.current?.focus({ preventScroll: true });
    runSearch(keyword, newPage);
  };

  const trimmedKeyword = keyword.trim();

  return (
    <section>
      <SectionTitle
        ref={headingRef}
        tabIndex={-1}
        title={trimmedKeyword ? `「${trimmedKeyword}」の検索結果：${totalCount}件` : '投稿'}
      />
      <div aria-live="polite" className="sr-only">
        {page > 1 ? `${page}ページ目・${totalCount}件の記事` : `${totalCount}件の記事`}
      </div>
      <search>
        <form className={searchFormStyles.form} onSubmit={handleSubmit}>
          <input
            ref={inputRef}
            className={searchFormStyles.input}
            type="search"
            name="q"
            value={keyword}
            placeholder="キーワードで検索"
            aria-label="ブログ記事を検索"
            onChange={(e) => setKeyword(e.target.value)}
          />
          <span className={styles.indicator} data-fetching={isFetching} aria-hidden="true" />
          {keyword !== '' && (
            <button
              className={searchFormStyles.button}
              type="button"
              aria-label="リセット"
              onClick={handleReset}
            >
              <FontAwesomeIcon icon={faXmark} size="sm" />
            </button>
          )}
          <button className={searchFormStyles.button} type="submit" aria-label="検索">
            <FontAwesomeIcon icon={faSearch} size="sm" />
          </button>
        </form>
      </search>
      {/* ライブリージョンは中身ごと後から追加すると読み上げられないことがあるため、器は常に置いて中身だけ差し替える */}
      <div role="status">
        {searchError?.kind === 'failed' && <p className={styles.error}>検索に失敗しました。</p>}
        {searchError?.kind === 'unauthorized' && (
          <p className={styles.error}>
            ログイン状態を確認できませんでした。ログインし直してください。
            <Link href={searchError.loginHref}>ログインページへ</Link>
          </p>
        )}
      </div>
      <ArticleCardList
        contents={contents}
        aboveTheFold
        headingLevel={2}
        emptyMessage={
          contents.length < 1
            ? trimmedKeyword
              ? `「${trimmedKeyword}」に一致する記事が見つかりませんでした。`
              : '記事が見つかりませんでした。'
            : undefined
        }
      />
      <Pagination
        pager={{ totalCount, limit: LIMIT, currentPage: page }}
        onPageChange={handlePageChange}
      />
    </section>
  );
}
