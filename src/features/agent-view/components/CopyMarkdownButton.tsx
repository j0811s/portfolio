'use client';

import { useState } from 'react';
import styles from '@/src/features/agent-view/styles/AgentView.module.css';

type CopyStatus = 'idle' | 'success' | 'error';

const STATUS_TEXT: Record<CopyStatus, string> = {
  idle: '',
  success: 'コピーしました',
  error: 'コピーできませんでした',
};

type Props = {
  markdown: string;
};

/**
 * Markdown 全文をクリップボードへコピーするボタン。
 * 結果は常に DOM にある role="status" の要素に出し、スクリーンリーダーへ通知する。
 */
export default function CopyMarkdownButton({ markdown }: Props) {
  const [status, setStatus] = useState<CopyStatus>('idle');

  const handleClick = async () => {
    try {
      // navigator.clipboard は非セキュアコンテキストなどで undefined になる
      await navigator.clipboard.writeText(markdown);
      setStatus('success');
    } catch {
      setStatus('error');
    }
  };

  return (
    <>
      <button type="button" className={styles.button} onClick={handleClick}>
        copy markdown
      </button>
      <span role="status" aria-live="polite" className={styles.status}>
        {STATUS_TEXT[status]}
      </span>
    </>
  );
}
