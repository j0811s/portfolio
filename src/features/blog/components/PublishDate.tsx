import styles from '@/src/features/blog/styles/PublishDate.module.css';
import { faCalendarDay, faClock } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import DateTime from '@/src/features/blog/components/DateTime';
import { isSameJstDate, isValidDateString } from '@/src/libs/date/formatJstDate';
import clsx from 'clsx';

const DateDisplay = ({ publishedAt, updatedAt }: { publishedAt: string; updatedAt: string }) => {
  const isSameDate = isSameJstDate(publishedAt, updatedAt);

  return (
    <div className={styles.postDate}>
      <FontAwesomeIcon className={styles.postDateIcon} icon={faCalendarDay} aria-label="公開日" />
      <DateTime date={publishedAt} />

      {!isSameDate && (
        <>
          <FontAwesomeIcon className={styles.postDateIcon} icon={faClock} aria-label="更新日" />
          <DateTime date={updatedAt} />
        </>
      )}
    </div>
  );
};

function PublishDate({
  publishedAt,
  updatedAt,
  className,
}: {
  publishedAt?: string;
  updatedAt?: string;
  className?: string;
}) {
  // 解釈できない日時は DateTime と同じく出さない（isSameJstDate が例外を投げないように先に確かめる）
  if (
    !publishedAt ||
    !updatedAt ||
    !isValidDateString(publishedAt) ||
    !isValidDateString(updatedAt)
  ) {
    return null;
  }

  return (
    <div className={clsx(styles.postDateContainer, className)}>
      <DateDisplay publishedAt={publishedAt} updatedAt={updatedAt} />
    </div>
  );
}

export default PublishDate;
