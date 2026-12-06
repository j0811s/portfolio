import Link from 'next/link';
import styles from '@/src/features/agent-view/styles/ViewSwitcher.module.css';

type View = 'human' | 'agent';

type Props = {
  current: View;
  humanHref: string;
  agentHref: string;
};

/** 人間向け表示と agent view を切り替える。現在の表示はリンクにしない。 */
export default function ViewSwitcher({ current, humanHref, agentHref }: Props) {
  const items: { view: View; href: string }[] = [
    { view: 'human', href: humanHref },
    { view: 'agent', href: agentHref },
  ];

  return (
    <nav className={styles.switcher} aria-label="表示の切り替え">
      <span>view as:</span>
      <span className={styles.options}>
        {items.map(({ view, href }) =>
          view === current ? (
            <span key={view} className={styles.current} aria-current="page">
              {view}
            </span>
          ) : (
            <Link key={view} href={href} prefetch={false} className={styles.link}>
              {view}
            </Link>
          )
        )}
      </span>
    </nav>
  );
}
