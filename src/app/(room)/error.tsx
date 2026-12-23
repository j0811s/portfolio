'use client';

import LoginError from '@/src/app/(login)/error';
import styles from '@/src/styles/pages/room.module.css';

type Props = {
  error: unknown;
  retry: () => void;
};

/**
 * ナビの部屋で起きた予期しないエラーの画面。(login) と同じ画面を、部屋の高さの中でスクロールできるように出す
 * （部屋の main はスクロールしないため）
 */
export default function RoomError({ error, retry }: Props) {
  return (
    <div className={styles.error}>
      <LoginError error={error} retry={retry} />
    </div>
  );
}
