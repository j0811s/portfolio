import styles from '@/src/features/blog/styles/Pagination.module.css';
import Link from 'next/link';
import { type ListSlug, listPath } from '@/src/libs/blog/listPath';

type PaginationParam = {
  pager: {
    totalCount: number;
    limit: number;
    currentPage?: number;
  };
  type?: {
    slug: ListSlug;
    id: string;
    name?: string;
  };
  onPageChange?: (page: number) => void;
};

/**
 * ページ番号の表示。数字だけだと読み上げが「リンク、2」になり何の数字か分からないため、
 * 見た目には出さない「ページ目」を続けて「2 ページ目」と読ませる（#96。aria-label は div では無視されうるため使わない）。
 * `.sr-only` は絶対配置でブロック扱いになるため、ブラウザが計算する名前は数字との間に空白が入る
 */
const pageLabel = (label: number) => (
  <>
    {label}
    <span className="sr-only">ページ目</span>
  </>
);

type PageItem = number | 'gapBefore' | 'gapAfter';

/**
 * 並べる項目。今のページの前後 2 ページに、先頭・末尾のページを足す。
 * 省略記号は間に 1 ページ以上抜けがあるときだけ挟む（隣り合う番号の間には出さない）
 */
const pageItems = (current: number, last: number): PageItem[] => {
  const from = Math.max(1, current - 2);
  const to = Math.min(last, current + 2);
  const items: PageItem[] = [];
  if (from > 1) items.push(1);
  if (from > 2) items.push('gapBefore');
  for (let page = from; page <= to; page++) items.push(page);
  if (to < last - 1) items.push('gapAfter');
  if (to < last) items.push(last);
  return items;
};

export default function Pagination({ pager, type, onPageChange }: PaginationParam) {
  const { totalCount, limit, currentPage = 1 } = pager;
  if (!totalCount) return;

  /**
   * ページ番号のリンク先。`trailingSlash: true` に合わせて末尾を `/` にし、1 ページ目は canonical と同じ一覧の先頭を指す（#78）。
   * `type` が無いときは統合した一覧（`/blog/?page=N`）を指す（`/blog/page/N/` は転送するだけのルートのため）。
   */
  const pageHref = (page: number): string => {
    if (type) return listPath(type.slug, type.id, page === 1 ? undefined : page);
    return page === 1 ? '/blog/' : `/blog/?page=${page}`;
  };

  const renderPage = (page: number) => {
    if (page === currentPage) {
      return (
        <div className={`${styles.currentText} ${styles.pageLink}`} aria-current="page">
          {pageLabel(page)}
        </div>
      );
    }
    if (onPageChange) {
      return (
        <button type="button" className={styles.pageLink} onClick={() => onPageChange(page)}>
          {pageLabel(page)}
        </button>
      );
    }
    return (
      <Link className={styles.pageLink} href={pageHref(page)}>
        {pageLabel(page)}
      </Link>
    );
  };

  return (
    <nav className={styles.container} aria-label="ページ送り">
      <ol className={styles.list}>
        {pageItems(currentPage, Math.ceil(totalCount / limit)).map((item) =>
          typeof item === 'number' ? (
            <li key={item} className={styles.listItem}>
              {renderPage(item)}
            </li>
          ) : (
            // 省略記号は li ごと隠す（div だけ隠すと「中身が空のリスト項目」として読まれ、項目数も増える）
            <li key={item} className={styles.listItem} aria-hidden="true">
              <div className={`${styles.pageLink} ${styles.omit}`}>...</div>
            </li>
          )
        )}
      </ol>
    </nav>
  );
}
