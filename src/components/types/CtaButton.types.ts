import type { ComponentProps } from 'react';
import type Link from 'next/link';

/**
 * ボタンの見た目。省略時は `default`（背景と同じ色の凸ボタン）。
 * `primary` は画面で一番大事な操作（送信・ログイン・再試行など）だけに使い、テーマ色で塗って他のボタンと区別する（#132）
 */
export type ButtonVariant = 'default' | 'primary';

/** `CtaActionButton`・`CtaLinkButton` に共通の props。片方にだけ足し忘れないよう 1 つにまとめる */
type CtaButtonOwnProps = {
  prevIcon?: boolean;
  nextIcon?: boolean;
  crossIcon?: boolean;
  variant?: ButtonVariant;
};

export type ButtonActionProps = ComponentProps<'button'> & CtaButtonOwnProps;

export type ButtonLinkProps = ComponentProps<typeof Link> &
  CtaButtonOwnProps & {
    asLink?: boolean;
  };
