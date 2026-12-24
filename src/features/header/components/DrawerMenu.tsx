'use client';

import styles from '@/src/features/header/styles/Drawer.module.css';
import { useAtom } from 'jotai';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { usePathname } from 'next/navigation';
import { drawerOpenedAtAtom } from '@/src/features/header/stores/atoms';
import { faHouse, faPenToSquare, faRobot } from '@fortawesome/free-solid-svg-icons';
import { RoomEntranceLink } from '@/src/features/room/components/RoomEntranceLink';
import { GithubLink } from '@/src/features/header/components/GithubLink';

const waitModalAnimation = (
  modal: HTMLDialogElement
): Promise<PromiseSettledResult<Animation>[]> => {
  const animation = modal.getAnimations();
  if (animation.length === 0) {
    return Promise.resolve([]);
  }
  return Promise.allSettled([...animation].map((animation) => animation.finished));
};

const MenuList = ({
  children,
  dialogRef,
}: {
  children: React.ReactNode;
  dialogRef: React.RefObject<HTMLDialogElement | null>;
}) =>
  createPortal(
    <dialog className={styles.drawer} ref={dialogRef} aria-label="メニュー">
      <nav className={styles.nav} aria-label="サイトナビゲーションメニュー">
        <ul className={styles.navList}>
          <li>
            <Link href={`/`}>
              <FontAwesomeIcon icon={faHouse} />
              <span>トップページ</span>
            </Link>
          </li>
          <li>
            <Link href={`/blog/`}>
              <FontAwesomeIcon icon={faPenToSquare} />
              <span>投稿</span>
            </Link>
          </li>
          <li>
            <RoomEntranceLink>
              <FontAwesomeIcon icon={faRobot} />
              <span>ナビの部屋</span>
            </RoomEntranceLink>
          </li>
          <li>
            <GithubLink />
          </li>
        </ul>
        {children}
      </nav>
    </dialog>,
    // react-doctor-disable-next-line react-doctor/no-unguarded-browser-global-in-render-or-hook-init -- isDrawerOpen が true（クライアントでの操作後）のときだけ描画される
    document.body
  );

export default function Drawer({ children }: { children: React.ReactNode }) {
  const [openedAt, setOpenedAt] = useAtom(drawerOpenedAtAtom);
  const pathname = usePathname();
  const isDrawerOpen = openedAt !== null && openedAt === pathname;
  // 閉じるアニメーションの途中。リンクで同じレイアウトの別のページへ移っても、閉じ終わるまで描き続ける
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  const shown = isDrawerOpen || closing;
  const dialogRef = useRef<HTMLDialogElement>(null);

  // 開いたページから移ったら閉じた扱いに戻す（戻るボタンで元のページへ戻ったときに開き直さないように）。
  // ルートグループをまたいでヘッダーが作り直されたときは、新しいドロワーがここで閉じた扱いにする
  useEffect(() => {
    if (!closing && openedAt !== null && openedAt !== pathname) {
      setOpenedAt(null);
    }
  }, [closing, openedAt, pathname, setOpenedAt]);

  // 開いたままページを移ってドロワーが外れたら、スクロールの止めを外す
  useEffect(() => {
    if (!shown) {
      return;
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [shown]);

  // react-doctor-disable-next-line react-doctor/no-set-state-after-await-in-effect -- 閉じるアニメーションを待ってから戻す。二重の実行は closingRef で防いでいる
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }

    const openDialog = () => {
      dialog.showModal();
      dialog.dataset.open = 'true';
      document.body.style.overflow = 'hidden';
    };

    const closeDialog = async () => {
      if (closingRef.current) {
        return;
      }
      closingRef.current = true;
      setClosing(true);
      dialog.dataset.open = '';
      await waitModalAnimation(dialog);
      dialog.close();
      setOpenedAt(null);
      document.body.style.overflow = '';
      closingRef.current = false;
      setClosing(false);
    };

    const handleKeyDown = async (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        await closeDialog();
      }
    };

    if (isDrawerOpen && !dialog.open) {
      openDialog();
    }

    if (!isDrawerOpen && dialog.open) {
      closeDialog();
    }

    dialog.addEventListener('click', closeDialog);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      dialog.removeEventListener('click', closeDialog);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isDrawerOpen, setOpenedAt]);

  return shown && <MenuList dialogRef={dialogRef}>{children}</MenuList>;
}
