import styles from '@/src/components/styles/ui/CtaButton.module.css';
import type { ButtonVariant } from '@/src/components/types/CtaButton.types';

/**
 * `CtaActionButton`・`CtaLinkButton` の見た目（`variant`）ごとに足すクラス。
 * `satisfies` で全ての `ButtonVariant` を書くことを強制し、見た目を増やしたときの書き漏れを型エラーにする（#132）
 */
export const variantClassName = {
  default: undefined,
  primary: styles.primary,
} satisfies Record<ButtonVariant, string | undefined>;
