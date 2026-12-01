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

export default function Pagination({ pager, type, onPageChange }: PaginationParam) {
  const { totalCount, limit, currentPage = 1 } = pager;
  if (!totalCount) return;

  const pageCount: number[] = [...Array(Math.ceil(totalCount / limit)).keys()];

  /**
   * ページ番号のリンク先。`trailingSlash: true` に合わせて末尾を `/` にし、1 ページ目は canonical と同じ一覧の先頭を指す（#78）。
   * `type` が無いときは統合した一覧（`/blog/?page=N`）を指す（`/blog/page/N/` は転送するだけのルートのため）。
   */
  const pageHref = (page: number): string => {
    if (type) return listPath(type.slug, type.id, page === 1 ? undefined : page);
    return page === 1 ? '/blog/' : `/blog/?page=${page}`;
  };

  const currentPageCheck = (page: number): boolean => currentPage === page + 1;

  const renderPageLink = (page: number, label: number) => {
    if (onPageChange) {
      return (
        <button type="button" className={styles.pageLink} onClick={() => onPageChange(page)}>
          {pageLabel(label)}
        </button>
      );
    }
    return (
      <Link className={styles.pageLink} href={pageHref(page)}>
        {pageLabel(label)}
      </Link>
    );
  };

  const firstPageNumber = () => {
    if (3 >= currentPage) return null;
    return (
      <>
        <li className={styles.listItem}>{renderPageLink(1, 1)}</li>
        {/* 省略記号は li ごと隠す（div だけ隠すと「中身が空のリスト項目」として読まれ、項目数も増える） */}
        <li className={styles.listItem} aria-hidden="true">
          <div className={`${styles.pageLink} ${styles.omit}`}>...</div>
        </li>
      </>
    );
  };

  const rangePageNumbers = pageCount.map((page) => {
    if (currentPage - 3 <= page && page <= currentPage + 1) {
      return (
        <li key={page} className={styles.listItem}>
          {currentPageCheck(page) ? (
            <div className={`${styles.currentText} ${styles.pageLink}`} aria-current="page">
              {pageLabel(page + 1)}
            </div>
          ) : (
            renderPageLink(page + 1, page + 1)
          )}
        </li>
      );
    }
    return null;
  });

  const lastPageNumber = () => {
    if (currentPage + 2 < pageCount.length) {
      return (
        <>
          <li className={styles.listItem} aria-hidden="true">
            <div className={`${styles.pageLink} ${styles.omit}`}>...</div>
          </li>
          <li className={styles.listItem}>{renderPageLink(pageCount.length, pageCount.length)}</li>
        </>
      );
    }
    return null;
  };

  return (
    <nav className={styles.container} aria-label="ページ送り">
      <ol className={styles.list}>
        {firstPageNumber()}
        {rangePageNumbers}
        {lastPageNumber()}
      </ol>
    </nav>
  );
}
