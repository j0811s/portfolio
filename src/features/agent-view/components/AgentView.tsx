import Link from 'next/link';
import CopyMarkdownButton from '@/src/features/agent-view/components/CopyMarkdownButton';
import styles from '@/src/features/agent-view/styles/AgentView.module.css';

type Props = {
  title: string;
  markdown: string;
  rawHref: string;
  humanHref: string;
};

/**
 * 人間向けページの内容を Markdown の生テキストで見せる agent view。
 * Markdown は React がエスケープして <pre> に出す。
 */
export default function AgentView({ title, markdown, rawHref, humanHref }: Props) {
  return (
    <div className={styles.container}>
      <h1 className="sr-only">{title}</h1>
      <div className={styles.toolbar}>
        <span className={styles.title}>[ agent view ]</span>
        <CopyMarkdownButton markdown={markdown} />
        {/* .md は Next.js のページではないためクライアント遷移させず通常の a 要素にする */}
        <a href={rawHref} className={styles.link}>
          raw .md
        </a>
        <Link href={humanHref} className={styles.humanLink}>
          view as human
        </Link>
      </div>
      <pre className={styles.markdown}>{markdown}</pre>
    </div>
  );
}
