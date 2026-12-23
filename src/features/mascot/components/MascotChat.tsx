'use client';

import { faXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  type FormEvent,
  type KeyboardEvent,
  type RefObject,
  useEffect,
  useId,
  useRef,
} from 'react';
import { CtaActionButton } from '@/src/components';
import clsx from 'clsx';
import { ChatErrorMessage } from '@/src/features/mascot/components/ChatErrorMessage';
import {
  CHAT_GREETING,
  isComposingKey,
  isSendKey,
  useMascotConversation,
} from '@/src/features/mascot/hooks/useMascotConversation';
import {
  type ChatAnchor,
  placeChatPanel,
  placementStyle,
} from '@/src/features/mascot/libs/chatPlacement';
import type { ChatFaceEvent } from '@/src/features/mascot/libs/faceController';
import styles from '@/src/features/mascot/styles/MascotChat.module.css';
import { CHAT_USER_MAX_LENGTH } from '@/src/libs/chat/validateChat';

type MascotChatProps = {
  /** 欄を置く元になる、マスコットの位置と画面の大きさ */
  anchor: ChatAnchor;
  /** 入力欄。開いたとき（もう開いていて、もう一度開かれたときも）に Mascot がフォーカスを移す */
  inputRef: RefObject<HTMLTextAreaElement | null>;
  onFace: (event: ChatFaceEvent) => void;
  onClose: () => void;
};

/**
 * マスコットの頭の上に出す、吹き出しのチャット欄（モーダルではないダイアログ）。
 *
 * 会話（履歴・送信・失敗の扱い）は useMascotConversation が持つ。閉じると（アンマウント）履歴も消え、開くたびに新しいおしゃべりになる
 */
export function MascotChat({ anchor, inputRef, onFace, onClose }: MascotChatProps) {
  const titleId = useId();
  const inputId = useId();
  const counterId = useId();
  const logRef = useRef<HTMLOListElement>(null);
  const { entries, input, setInput, pending, error, latestReply, canSend, send } =
    useMascotConversation({ onFace, restoreSeparator: '\n' });

  // 開いたら入力欄へフォーカスを移す
  useEffect(() => {
    inputRef.current?.focus();
  }, [inputRef]);

  // 発言が増えたら、いちばん下（新しい発言）まで送る
  // biome-ignore lint/correctness/useExhaustiveDependencies: 発言の数と待っている状態が変わったときにだけ送る
  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [entries.length, pending]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void send();
  };

  // Enter で送り、Shift+Enter で改行する
  const handleInputKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!isSendKey(event)) return;
    event.preventDefault();
    void send();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDialogElement>) => {
    if (event.key !== 'Escape' || isComposingKey(event)) return;
    event.preventDefault();
    onClose();
  };

  const placement = placeChatPanel(anchor);

  return (
    // モーダルにしない（ページの操作を止めない）ため、showModal() ではなく open で開いたまま描き、閉じるときは要素ごと外す。
    // Escape はモーダルでないと閉じないので、自分で受け持つ
    <dialog
      open
      aria-labelledby={titleId}
      className={clsx(styles.panel, placement.tailX !== null && styles.withTail)}
      style={placementStyle(placement)}
      onKeyDown={handleKeyDown}
      data-mascot-chat
    >
      <div className={styles.header}>
        <p id={titleId} className={styles.title}>
          ナビとおしゃべり
        </p>
        <button type="button" className={styles.close} aria-label="閉じる" onClick={onClose}>
          <FontAwesomeIcon icon={faXmark} />
        </button>
      </div>
      <ol ref={logRef} className={styles.log}>
        <li className={styles.assistant}>
          <span className="sr-only">ナビ：</span>
          {CHAT_GREETING}
        </li>
        {entries.map((entry) => (
          <li key={entry.id} className={entry.role === 'user' ? styles.user : styles.assistant}>
            <span className="sr-only">{entry.role === 'user' ? 'あなた：' : 'ナビ：'}</span>
            {entry.content}
          </li>
        ))}
        {pending && (
          <li className={styles.assistant}>
            <span className="sr-only">ナビ：</span>
            <span className={styles.thinking}>考え中…</span>
          </li>
        )}
      </ol>
      {/* 返事を読み上げる。器は常に置き、中身だけを差し替える（後から器ごと足すと読み上げられないことがある） */}
      <div aria-live="polite" className="sr-only">
        {/* 発言ごとに key を変えて要素を入れ替える。同じ文の返事が続いても、文字が変わらないと読み上げられないため */}
        {latestReply && <span key={latestReply.id}>{latestReply.content}</span>}
      </div>
      <div role="status" className={styles.status}>
        {error && (
          <p className={styles.error}>
            <ChatErrorMessage error={error} />
          </p>
        )}
      </div>
      <form className={styles.form} onSubmit={handleSubmit}>
        <label htmlFor={inputId} className="sr-only">
          ナビに話しかける
        </label>
        <textarea
          ref={inputRef}
          id={inputId}
          className={styles.input}
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={handleInputKeyDown}
          maxLength={CHAT_USER_MAX_LENGTH}
          rows={2}
          placeholder="話しかけてね（Shift+Enter で改行）"
          aria-describedby={counterId}
        />
        <div className={styles.footer}>
          <span id={counterId} className={styles.counter}>
            {input.length}/{CHAT_USER_MAX_LENGTH}
            <span className="sr-only">文字</span>
          </span>
          <CtaActionButton
            type="submit"
            variant="primary"
            className={styles.send}
            disabled={!canSend}
          >
            送る
          </CtaActionButton>
        </div>
      </form>
    </dialog>
  );
}
