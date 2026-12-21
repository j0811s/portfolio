import { GlobalHeader } from '@/src/features/header';
import styles from '@/src/styles/pages/room.module.css';

/**
 * ナビの部屋（/room/）のレイアウト。部屋がヘッダーの下の高さいっぱいに広がるよう、ヘッダーだけを置く。
 * (login) のレイアウトのフッターと左下のマスコット（部屋にはナビがいる）は置かない。
 * 認証は他のページと同じ src/proxy.ts が確かめる
 */
export default function RoomLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <GlobalHeader />
      <main className={styles.main}>{children}</main>
    </>
  );
}
