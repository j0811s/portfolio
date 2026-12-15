import styles from '@/src/features/blog/styles/RelatedArticles.module.css';
import { SectionTitle } from '@/src/components';
import ArticleCardList from '@/src/features/blog/components/ArticleCardList';

const TITLE_ID = 'related-articles';

type Props = {
  /** microCMS で記事ごとに選んだ関連記事（`Blog['related']`）。キーが無い記事もある */
  posts?: BlogPost[];
  /** 表示中の記事の ID。編集者が記事自身を選んでいても出さないため */
  currentId: string;
};

/** 記事の本文の下に出す関連記事。出す記事が無ければ何も描画しない */
export default function RelatedArticles({ posts = [], currentId }: Props) {
  const related = posts.filter((post) => post.id !== currentId);

  if (related.length === 0) return null;

  return (
    <section className={styles.related} aria-labelledby={TITLE_ID}>
      <SectionTitle id={TITLE_ID} title="関連記事" level={2} />
      <ArticleCardList contents={related} />
    </section>
  );
}
