'use client';

import styles from '@/src/features/footer/styles/GlobalFooter.module.css';
import Link from 'next/link';
import dynamic from 'next/dynamic';

const PageTop = dynamic(() => import('./PageTop'), { ssr: false });

export default function GlobalFooter() {
  return (
    <>
      <PageTop />
      {/* data-global-footer: マスコットがこのフッターに重ならないよう位置を読む目印（記事の中の footer と区別する） */}
      <footer className={styles.container} data-global-footer>
        <div className={styles.inner}>
          <div className={styles.top}>
            <nav className={styles.navigation} aria-label="フッターナビゲーション">
              <ul className={styles.navigationList}>
                <li className={styles.navigationListItem}>
                  <Link className={styles.navigationListItemLink} href="/">
                    トップページ
                  </Link>
                </li>
                <li className={styles.navigationListItem}>
                  <Link className={styles.navigationListItemLink} href="/blog/">
                    投稿
                  </Link>
                </li>
                <li className={styles.navigationListItem}>
                  <Link className={styles.navigationListItemLink} href="/resume/">
                    職務経歴書
                  </Link>
                </li>
                <li className={styles.navigationListItem}>
                  <Link className={styles.navigationListItemLink} href="/contact/">
                    お問い合わせ
                  </Link>
                </li>
              </ul>
            </nav>
          </div>
          <small className={styles.copyright} translate="no">
            &copy; j-sato
          </small>
        </div>
      </footer>
    </>
  );
}
