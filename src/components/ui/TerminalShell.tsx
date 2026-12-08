'use client';

import type { ShellOptions } from '@wterm/just-bash';
import { BashShell } from '@wterm/just-bash';
import { Terminal, useTerminal } from '@wterm/react';
import '@wterm/react/css';
import { useRouter } from 'next/navigation';
import { useCallback, useRef } from 'react';

const NAV_MARKER = 'WTERM_NAV:';

/*
 * wterm の CSS（@wterm/react/css）はレイヤーの外にあり、どのレイヤーの指定より強いため、上書きはインラインで行う。
 * 親要素いっぱいに広げ（親は position: relative で高さを持つこと）、枠（TerminalFrame）の本体と同じ背景にして
 * wterm 自身の角丸・影を消す（サーバーで描画した見出しと端末が 1 枚の画面に見えるように）
 */
const FILL_STYLE = {
  position: 'absolute',
  inset: 0,
  height: 'auto',
  borderRadius: 0,
  boxShadow: 'none',
  '--term-bg': 'var(--terminal-bg, #0d1117)',
  // サーバーで描画した上の行（404 ページの見出しなど）と字体をそろえ、上の余白を消して続けて見せる
  '--term-font-family': 'var(--font-mono)',
  paddingTop: 0,
} as React.CSSProperties;

interface TerminalShellProps extends ShellOptions {
  cols?: number;
  rows?: number;
}

/**
 * just-bash のシェルをつないだ wterm の端末。ブラウザ専用のため `dynamic(..., { ssr: false })` で読み込む。
 * 大きさは親要素に合わせて自動で変わる（autoResize）。ウィンドウ枠は `TerminalFrame` が受け持つ。
 */
export default function TerminalShell({
  cols = 80,
  rows = 24,
  ...shellOptions
}: TerminalShellProps) {
  const { ref, write } = useTerminal();
  const { push } = useRouter();
  const shellRef = useRef<BashShell | null>(null);
  const shellOptionsRef = useRef(shellOptions);

  const wrappedWrite = useCallback(
    (data: string) => {
      const match = data.match(new RegExp(`${NAV_MARKER}([^\\r\\n]+)`));
      if (match) {
        const visible = data.replace(new RegExp(`${NAV_MARKER}[^\\r\\n]*\\r?\\n?`), '');
        if (visible) {
          write(visible);
        }
        setTimeout(() => push(match[1]), 1000);
        return;
      }
      write(data);
    },
    [write, push]
  );

  const handleReady = useCallback(() => {
    if (shellRef.current) return;
    const shell = new BashShell(shellOptionsRef.current);
    shellRef.current = shell;
    shell.attach(wrappedWrite);
  }, [wrappedWrite]);

  const handleData = useCallback((data: string) => {
    shellRef.current?.handleInput(data);
  }, []);

  return (
    <Terminal
      ref={ref}
      cols={cols}
      rows={rows}
      autoResize={true}
      style={FILL_STYLE}
      theme="portfolio"
      cursorBlink
      onReady={handleReady}
      onData={handleData}
    />
  );
}
