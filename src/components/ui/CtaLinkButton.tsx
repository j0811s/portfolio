import clsx from 'clsx';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import styles from '@/src/components/styles/ui/CtaButton.module.css';
import Link from 'next/link';
import { faArrowLeftLong, faArrowRightLong, faXmark } from '@fortawesome/free-solid-svg-icons';
import type { ButtonLinkProps } from '@/src/components/types/CtaButton.types';
import { variantClassName } from './ctaButtonVariant';

const PrevIcon = () => <FontAwesomeIcon icon={faArrowLeftLong} className={styles.icon} />;
const NextIcon = () => <FontAwesomeIcon icon={faArrowRightLong} className={styles.icon} />;
const CrossIcon = () => <FontAwesomeIcon icon={faXmark} className={styles.icon} />;

export default function CtaLinkButton({
  prevIcon = false,
  nextIcon = false,
  crossIcon = false,
  asLink = true,
  variant = 'default',
  children,
  ...linkProps
}: ButtonLinkProps) {
  const className = clsx(styles.button, variantClassName[variant], linkProps.className);
  return asLink ? (
    <Link {...linkProps} className={className}>
      {crossIcon && <CrossIcon />}
      {prevIcon && !nextIcon && <PrevIcon />}
      {children}
      {!prevIcon && nextIcon && <NextIcon />}
    </Link>
  ) : (
    <div className={className}>
      {crossIcon && <CrossIcon />}
      {prevIcon && !nextIcon && <PrevIcon />}
      {children}
      {!prevIcon && nextIcon && <NextIcon />}
    </div>
  );
}
