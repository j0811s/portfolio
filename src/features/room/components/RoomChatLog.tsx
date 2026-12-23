'use client';

import { faChevronDown, faChevronUp } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import clsx from 'clsx';
import {
  type ChangeEvent,
  type FocusEvent,
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import {
  CHAT_GREETING,
  ChatErrorMessage,
  type ChatFaceEvent,
  type ChatEntry,
  type ChatError,
  chatErrorText,
  isComposingKey,
  isSendKey,
  useMascotConversation,
} from '@/src/features/mascot';
import { NaviBubble, type NaviSpeech } from '@/src/features/room/components/NaviBubble';
import type { NaviAnchorStore } from '@/src/features/room/components/naviAnchor';
import { useChatLogDrag } from '@/src/features/room/hooks/useChatLogDrag';
import styles from '@/src/features/room/styles/RoomChatLog.module.css';
import { CHAT_USER_MAX_LENGTH } from '@/src/libs/chat/validateChat';
import { formatJstClock } from '@/src/libs/date/formatJstDate';

const SPEAKERS = { navi: 'ナビ', you: 'あなた' } as const;

type ChatLineProps = {
  /** 発言した時刻（エポックミリ秒） */
  at: number;
  /** 話した人。お知らせの行には無い */
  speaker?: keyof typeof SPEAKERS;
  children: ReactNode;
};

/** ログの 1 行。発言は `[HH:MM] 名前: 発言`、お知らせは `[HH:MM] * お知らせ`（時刻は日本時間） */
function ChatLine({ at, speaker, children }: ChatLineProps) {
  const time = formatJstClock(at);
  return (
    <li className={clsx(styles.line, !speaker && styles.system)}>
      <time dateTime={time} className={styles.time}>{`[${time}]`}</time>{' '}
      {speaker ? <span className={styles[speaker]}>{SPEAKERS[speaker]}</span> : '* '}
      {speaker && ': '}
      {children}
    </li>
  );
}

/**
 * ナビの頭の上に出す言葉。失敗も出す（ログをたたんでいると、お知らせの行が見えないため）。
 * 返事を待つあいだは何も出さない（前の返事を出し直さない）
 */
const speechOf = (
  pending: boolean,
  error: ChatError | null,
  reply: ChatEntry | null
): NaviSpeech | null => {
  if (pending) return null;
  if (error) return { key: `error-${error.at}`, text: chatErrorText(error) };
  return reply && { key: `reply-${reply.id}`, text: reply.content };
};

type RoomChatLogProps = {
  /** ナビが出ているか。出るまでは入力できない（「ナビと話す」ボタンと同じ） */
  ready: boolean;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  /** 入力欄を押した・打ち始めた・送った（ナビが話す姿になる） */
  onTalk: () => void;
  onFace: (event: ChatFaceEvent) => void;
  anchors: NaviAnchorStore;
  /** パソコン・本棚・夢の吹き出しが、ナビの頭の上に出ている */
  panelOpen: boolean;
  logRef: RefObject<HTMLElement | null>;
  inputRef: RefObject<HTMLInputElement | null>;
  /** Escape でたたんだとき、開く前の要素が無ければフォーカスを移す先 */
  roomRef: RefObject<HTMLElement | null>;
};

/**
 * ナビの部屋の右下に置く、オンラインゲーム風のチャットログ。最新の返事と失敗は、ナビの頭の上の吹き出し（NaviBubble）にも出す。
 *
 * 会話（履歴・送信・失敗の扱い）は、左下のマスコットの吹き出しと同じ useMascotConversation が持つ。
 * たたんでも会話は続く（履歴は残り、待っている返事も取り消さない。返事は頭の上と読み上げに出る）。部屋を離れると消える。
 * 部屋の操作（歩く・調べる）では、たたまない。見出しをつかむと、部屋の中で動かせる
 */
export function RoomChatLog({
  ready,
  expanded,
  onExpandedChange,
  onTalk,
  onFace,
  anchors,
  panelOpen,
  logRef,
  inputRef,
  roomRef,
}: RoomChatLogProps) {
  const titleId = useId();
  const inputId = useId();
  const linesRef = useRef<HTMLOListElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const [enteredAt] = useState(() => Date.now());
  const { entries, input, setInput, pending, error, latestReply, canSend, send } =
    useMascotConversation({
      onFace,
      restoreSeparator: ' ',
    });

  const { handleProps, isDragClick } = useChatLogDrag({ logRef, roomRef, expanded });

  // 行が増えた・開いたら、いちばん下（新しい行）まで送る
  // biome-ignore lint/correctness/useExhaustiveDependencies: 行が変わったときと開いたときにだけ送る
  useEffect(() => {
    const lines = linesRef.current;
    if (lines) lines.scrollTop = lines.scrollHeight;
  }, [entries.length, pending, error, expanded]);

  // ログの外から来たとき、Escape で戻る先を覚える（「ナビと話す」から来たらそのボタン、ナビのクリックなら部屋）
  const handleFocus = (event: FocusEvent<HTMLElement>) => {
    const from = event.relatedTarget;
    if (from instanceof HTMLElement && !event.currentTarget.contains(from)) {
      openerRef.current = from;
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Escape' || isComposingKey(event) || !expanded) return;
    event.preventDefault();
    event.stopPropagation();
    onExpandedChange(false);
    const opener = openerRef.current;
    (opener?.isConnected ? opener : roomRef.current)?.focus();
  };

  const handleToggle = (event: MouseEvent<HTMLButtonElement>) => {
    if (isDragClick(event)) return;
    // Safari はボタンのクリックでフォーカスを移さない。入力欄にフォーカスが残ったままたたむと、body に落ちる
    event.currentTarget.focus();
    onExpandedChange(!expanded);
  };

  const handleSend = () => {
    if (canSend) onTalk();
    void send();
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    handleSend();
  };

  // フォーカスだけでは話しかけたことにしない。Tab で通るだけで、パソコン・本棚・夢の吹き出しが閉じたり、眠っているナビが起きたりするため
  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (input === '') onTalk();
    setInput(event.target.value);
  };

  // 変換を確定する Enter で送らないよう、form の送信に任せずに見分ける（スマホの「送信」キーは form の送信で受ける）
  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    if (isSendKey(event)) handleSend();
  };

  return (
    <>
      <section
        ref={logRef}
        aria-labelledby={titleId}
        className={clsx(styles.log, expanded && styles.expanded)}
        onFocus={handleFocus}
        onKeyDown={handleKeyDown}
        data-room-chat
      >
        <h2 id={titleId} className={styles.title}>
          <button
            type="button"
            className={styles.toggle}
            aria-expanded={expanded}
            title="ドラッグか Shift+矢印キーで動かせます"
            {...handleProps}
            onClick={handleToggle}
          >
            ナビとのチャット
            <FontAwesomeIcon icon={expanded ? faChevronDown : faChevronUp} />
          </button>
        </h2>
        {expanded && (
          <>
            <ol ref={linesRef} className={styles.lines}>
              <ChatLine at={enteredAt}>ナビの部屋に入りました</ChatLine>
              <ChatLine at={enteredAt} speaker="navi">
                {CHAT_GREETING}
              </ChatLine>
              {entries.map((entry) => (
                <ChatLine
                  key={entry.id}
                  at={entry.at}
                  speaker={entry.role === 'user' ? 'you' : 'navi'}
                >
                  {entry.content}
                </ChatLine>
              ))}
              {pending && (
                <ChatLine at={entries.at(-1)?.at ?? enteredAt} speaker="navi">
                  考え中…
                </ChatLine>
              )}
              {error && (
                <ChatLine at={error.at}>
                  <ChatErrorMessage error={error} />
                </ChatLine>
              )}
            </ol>
            <form className={styles.form} onSubmit={handleSubmit}>
              <label htmlFor={inputId} className="sr-only">
                ナビに話しかける
              </label>
              <input
                ref={inputRef}
                id={inputId}
                type="text"
                className={styles.input}
                value={input}
                onChange={handleChange}
                onClick={onTalk}
                onKeyDown={handleInputKeyDown}
                disabled={!ready}
                maxLength={CHAT_USER_MAX_LENGTH}
                autoComplete="off"
                enterKeyHint="send"
                placeholder={`メッセージを入力（${CHAT_USER_MAX_LENGTH} 文字まで）`}
              />
            </form>
          </>
        )}
        {/* 返事と失敗を読み上げる。たたんでいるあいだも読み上げるよう、器はいつも置く。自分の発言は読み上げない。
            発言ごとに key を変えて要素を入れ替える（同じ文の返事が続いても、文字が変わらないと読み上げられないため） */}
        <div aria-live="polite" className="sr-only">
          {latestReply && <span key={latestReply.id}>{latestReply.content}</span>}
        </div>
        <div aria-live="polite" className="sr-only">
          {error && <span key={error.at}>{chatErrorText(error)}</span>}
        </div>
      </section>
      <NaviBubble
        speech={speechOf(pending, error, latestReply)}
        anchors={anchors}
        covered={panelOpen}
      />
    </>
  );
}
