'use client';

import { useSyncExternalStore } from 'react';
import type { MascotChatBridge } from '@/src/features/mascot/components/chatBridge';
import { MascotChat } from '@/src/features/mascot/components/MascotChat';
import styles from '@/src/features/mascot/styles/Mascot.module.css';

const closedOnServer = () => null;

type MascotTalkProps = {
  chat: MascotChatBridge;
};

/**
 * マスコットに話しかける入り口とチャット欄。Mascot の入れ物（aria-hidden の飾り）の後ろの兄弟として置く。
 * 「マスコットと話す」ボタンはキーボード用で、フォーカスしたときだけ見える。
 * WebGL が使えずマスコットを出さないときは、CSS（.container の後ろの兄弟の .talkButton）で一緒に隠す
 */
export function MascotTalk({ chat }: MascotTalkProps) {
  const anchor = useSyncExternalStore(chat.subscribe, chat.getAnchor, closedOnServer);

  return (
    <>
      <button type="button" className={styles.talkButton} onClick={chat.open}>
        マスコットと話す
      </button>
      {anchor && (
        <MascotChat
          anchor={anchor}
          inputRef={chat.inputRef}
          onFace={chat.face}
          onClose={chat.close}
        />
      )}
    </>
  );
}
