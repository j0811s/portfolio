'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { warnOnce } from '@/src/features/mascot/libs/warnOnce';

const ROOM_PATH = '/room/';
/** これより長くかかるなら、動きを見せずに移る */
const MAX_PREPARE_MS = 1000;

const loadEntrance = () => import('./playRoomEntrance');

const warn = (error: unknown) =>
  warnOnce('room-entrance', `部屋に入る動きを見せずに移ります: ${String(error)}`);

const canPlay = () =>
  document.querySelector('[data-mascot][data-state="ready"]') !== null &&
  !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const preload = () => {
  if (canPlay()) loadEntrance().catch(warn);
};

/** モーダルのメニューは重ね絵より手前に出るため、閉じ終わるのを待つ */
const waitForDialogClose = async (deadline: number) => {
  while (document.querySelector('dialog:modal') && performance.now() < deadline) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
};

async function enterRoom(push: () => void): Promise<void> {
  const startPath = window.location.pathname;
  const deadline = performance.now() + MAX_PREPARE_MS;
  const timeout = new Promise<null>((resolve) => setTimeout(resolve, MAX_PREPARE_MS, null));
  const [entrance] = await Promise.all([
    Promise.race([
      loadEntrance().catch((error: unknown) => {
        warn(error);
        return null;
      }),
      timeout,
    ]),
    waitForDialogClose(deadline),
  ]);
  // 待っているあいだに、ほかのリンクや「戻る」で移っていたら、そちらを優先する
  if (window.location.pathname !== startPath) return;
  let played = false;
  try {
    played = entrance?.playRoomEntrance(push) ?? false;
  } catch (error) {
    warn(error);
  }
  if (!played) push();
}

type RoomEntranceLinkProps = {
  className?: string;
  children: ReactNode;
};

/** ナビの部屋へのリンク。押すと、ナビがドアを開けて部屋に入る動きを見せてから移る */
export function RoomEntranceLink({ className, children }: RoomEntranceLinkProps) {
  const router = useRouter();

  return (
    <Link
      className={className}
      href={ROOM_PATH}
      onPointerEnter={preload}
      onFocus={preload}
      onNavigate={(event) => {
        if (!canPlay()) return;
        event.preventDefault();
        enterRoom(() => router.push(ROOM_PATH));
      }}
    >
      {children}
    </Link>
  );
}
