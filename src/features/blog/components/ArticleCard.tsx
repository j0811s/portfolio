import styles from '@/src/features/blog/styles/ArticleCard.module.css';
import clsx from 'clsx';
import Link from 'next/link';
import PublishDate from '@/src/features/blog/components/PublishDate';
import Eyecatch from '@/src/features/blog/components/Eyecatch';

interface Props extends BlogPost {
  className?: string;
  eagerEyecatch?: boolean;
  headingLevel?: 2 | 3;
}

export default function ArticleCard(props: Props) {
  const TitleTag = `h${props.headingLevel ?? 3}` as const;

  return (
    <Link className={clsx(styles.link, props.className ?? '')} href={`/blog/${props.id}/`}>
      <article className={styles.post}>
        <Eyecatch
          className={styles.thmubnail}
          src={props.eyecatch?.url}
          width={props.eyecatch?.width}
          height={props.eyecatch?.height}
          eager={props.eagerEyecatch}
        />
        <div className={styles.postInner}>
          <TitleTag className={clsx(styles.title, 'u-ellipsis')}>{props.title}</TitleTag>
          <PublishDate publishedAt={props.publishedAt} updatedAt={props.updatedAt} />
        </div>
      </article>
    </Link>
  );
}
