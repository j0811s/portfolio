import clsx from 'clsx';
import styles from '@/src/features/blog/styles/ArticleCardList.module.css';
import ArticleCard from '@/src/features/blog/components/ArticleCard';

interface Props {
  contents: BlogPost[];
  className?: string;
  emptyMessage?: string;
  /** ページの先頭に置く一覧。最初に出る画像（画像の無い記事は飛ばす）だけを優先して読み込む */
  aboveTheFold?: boolean;
}

export default function ArticleCardList({
  contents,
  className = '',
  emptyMessage,
  aboveTheFold = false,
}: Props) {
  if (contents.length < 1) {
    return emptyMessage ? <p className={styles.empty}>{emptyMessage}</p> : null;
  }

  const eagerId = aboveTheFold ? contents.find(({ eyecatch }) => eyecatch)?.id : undefined;

  return (
    <ul className={clsx(styles.list, className)}>
      {contents.map((content) => (
        <li className={styles.item} key={content.id}>
          <ArticleCard {...content} eagerEyecatch={content.id === eagerId} />
        </li>
      ))}
    </ul>
  );
}
