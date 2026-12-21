'use client';

import styles from '@/src/features/header/styles/Drawer.module.css';
import { useSetAtom } from 'jotai';
import { usePathname } from 'next/navigation';
import { drawerOpenedAtAtom } from '@/src/features/header/stores/atoms';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBars } from '@fortawesome/free-solid-svg-icons';

export default function DrawerOpenButton() {
  const setDrawerOpenedAt = useSetAtom(drawerOpenedAtAtom);
  const pathname = usePathname();

  return (
    <button
      aria-label="メニューを開く"
      className={styles.openButton}
      onClick={() => setDrawerOpenedAt(pathname)}
      type="button"
    >
      <FontAwesomeIcon icon={faBars} />
    </button>
  );
}
