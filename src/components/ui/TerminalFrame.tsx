import styles from '@/src/components/styles/ui/TerminalFrame.module.css';
import clsx from 'clsx';

type Props = {
  children: React.ReactNode;
  className?: string;
  /** タイトルバーの中央に出す文字（ウィンドウ名。見出しではない） */
  title?: string;
};

/**
 * ターミナル風のウィンドウ枠（タイトルバーと黒い本体）。
 * Server Component のまま描画できるよう、wterm には依存しない。中身の端末（`TerminalShell`）は
 * ブラウザだけで読み込むため、見出しなどサーバーで出したい内容は枠の `children` に直接置く。
 */
export default function TerminalFrame({ children, className, title = 'bash' }: Props) {
  return (
    <div className={clsx(styles.window, className)}>
      {/* 信号の丸とウィンドウ名は飾りのため、読み上げない */}
      <div className={styles.titleBar} aria-hidden="true">
        <span className={styles.dotRed} />
        <span className={styles.dotYellow} />
        <span className={styles.dotGreen} />
        <span className={styles.title}>{title}</span>
      </div>
      <div className={styles.body}>{children}</div>
    </div>
  );
}
