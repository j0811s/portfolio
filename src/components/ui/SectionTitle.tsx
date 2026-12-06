import styles from '@/src/components/styles/ui/SectionTitle.module.css';
import clsx from 'clsx';

type Props = {
  children?: React.ReactNode;
  className?: string;
  /** 節の `aria-labelledby` から参照するときに使う */
  id?: string;
  title: string;
  label?: string;
  variant?: 'default' | 'editorial';
  level?: 1 | 2 | 3 | 4 | 5 | 6;
  /** 見出しにプログラムからフォーカスを移すときに使う（`tabIndex={-1}` と組み合わせる） */
  ref?: React.Ref<HTMLHeadingElement>;
  /** プログラムからのフォーカス専用。見出しを Tab でたどる対象に入れないよう `-1` だけを受け付ける */
  tabIndex?: -1;
};

export default function SectionTitle({
  children,
  className,
  id,
  title,
  label,
  variant = 'default',
  level = 1,
  ref,
  tabIndex,
}: Props) {
  const TitleTag = `h${level}` as const;

  if (variant === 'editorial') {
    return (
      <div className={clsx(styles.editorialWrapper, className)}>
        {label && (
          <span className={styles.editorialNumber} aria-hidden="true">
            {label}
          </span>
        )}
        <TitleTag id={id} className={styles.editorialTitle} ref={ref} tabIndex={tabIndex}>
          {children}
          <span>{title}</span>
        </TitleTag>
      </div>
    );
  }

  return (
    <TitleTag id={id} className={clsx(styles.title, className ?? '')} ref={ref} tabIndex={tabIndex}>
      {children}
      <span>{title}</span>
    </TitleTag>
  );
}
