import styles from '@/src/styles/pages/not-found.module.css';
import Link from 'next/link';
import { TerminalFrame } from '@/src/components';
import { GlobalHeader } from '@/src/features/header';
import { GlobalFooter } from '@/src/features/footer';
import { NotFoundTerminal } from '@/src/features/not-found';

export default function NotFound() {
  return (
    <>
      <GlobalHeader />
      {/* main 全体を 1 枚のターミナルにする */}
      <main className={styles.main}>
        <TerminalFrame title="bash — 404" className={styles.terminal}>
          {/*
           * 見出しと戻るリンクは端末の出力の体裁でサーバー描画する。
           * 端末（wterm）はブラウザだけで読み込むため、読み込み前や JavaScript が無くても見出しとリンクが出る
           */}
          <div className={styles.output}>
            <p className={styles.command}>
              <span className={styles.prompt} aria-hidden="true">
                $
              </span>{' '}
              curl -I $REQUEST_URL
            </p>
            <h1 className={styles.heading}>
              <span className={styles.code}>404</span>{' '}
              <span className={styles.message}>ページが見つかりませんでした</span>
            </h1>
            <p className={styles.description}>
              お探しのページは移動・削除されたか、URL が間違っている可能性があります。
            </p>
            {/* wterm は読み込み時に入力欄へフォーカスし、Tab を補完としてシェルに送るため、抜け方を示す */}
            <p className={styles.hint}>
              下の端末でコマンドを入力できます。端末から抜けるには <kbd>Esc</kbd> の後に{' '}
              <kbd>Tab</kbd>（戻るときは <kbd>Shift</kbd>+<kbd>Tab</kbd>）を押します。
            </p>
            <p className={styles.links}>
              <span aria-hidden="true">→ </span>
              <Link href="/" className={styles.link}>
                トップページへ戻る
              </Link>
            </p>
          </div>
          {/* 端末の場所はサーバー描画の時点で確保しておき、読み込み後に高さが変わらないようにする */}
          <div className={styles.shell}>
            <NotFoundTerminal />
          </div>
        </TerminalFrame>
      </main>
      <GlobalFooter />
    </>
  );
}
