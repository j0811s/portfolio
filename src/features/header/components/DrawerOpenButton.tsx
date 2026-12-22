'use client';

import styles from '@/src/features/header/styles/Drawer.module.css';
import { useSetAtom } from 'jotai';
import { usePathname } from 'next/navigation';
import { drawerOpenedAtAtom } from '@/src/features/header/stores/atoms';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBars } from '@fortawesome/free-solid-svg-icons';

export default function DrawerOpenButton() {
  const setDrawerOpenedAt = useSetAtom(drawerOpenedAtAtom);
  // react-doctor-disable-next-line react-doctor/rerender-defer-reads-hook -- 開いたページを DrawerMenu の usePathname と同じ形で持つため。window.location.pathname だと末尾の / の扱いが食い違いうる。再描画はページの移動のときだけ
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
