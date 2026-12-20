'use client';

import { faXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import Link from 'next/link';
import {
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent,
  type RefObject,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { CtaActionButton } from '@/src/components';
import clsx from 'clsx';
import {
  type ChatAnchor,
  type ChatPlacement,
  placeChatPanel,
} from '@/src/features/mascot/libs/chatPlacement';
import styles from '@/src/features/mascot/styles/MascotChat.module.css';
import {
  CHAT_MAX_MESSAGES,
  CHAT_USER_MAX_LENGTH,
  type ChatMessage,
} from '@/src/libs/chat/validateChat';

/** 表情を切り替えるきっかけ（Mascot が FaceController に伝える） */
export type ChatFaceEvent = 'chatWait' | 'chatReply' | 'chatError';

/**
 * 返事を受け取れなかった理由。unauthorized はログインの期限切れなど（/api/chat が 401）。
 * unavailable はサーバーの設定の誤り（500。キーの誤りなど）で、送り直しても直らない
 */
type ChatError =
  | { kind: 'unauthorized'; loginHref: string }
  | { kind: 'tooMany' }
  | { kind: 'unavailable' }
  | { kind: 'failed' };

/** 欄に並べる発言。key に使う番号を持つ（送るときは role と content だけにする） */
type Entry = ChatMessage & { id: number };

/** /api/chat が 200 以外を返したことを表す */
class ChatResponseError extends Error {
  override name = 'ChatResponseError';
  constructor(readonly status: number) {
    super(`/api/chat responded ${status}`);
  }
}

/**
 * 返事を待つ上限（ミリ秒）。サーバーの API の打ち切り（20 秒 × 再試行 1 回）より長くし、
 * FaceController の chatWait の表示時間（60 秒）より短くする（読み込み中の顔はこの失敗の chatError で終わる）
 */
const CHAT_TIMEOUT_MS = 45_000;

const GREETING = 'こんにちは！このサイトの案内や、ちょっとしたおしゃべりができるよ。';

const errorFor = (error: unknown): ChatError => {
  if (error instanceof ChatResponseError && error.status === 401) {
    // 再ログイン後に今のページへ戻れるよう、今の URL（パス＋クエリ）を callbackUrl に渡す
    const here = `${window.location.pathname}${window.location.search}`;
    return { kind: 'unauthorized', loginHref: `/auth?callbackUrl=${encodeURIComponent(here)}` };
  }
  if (error instanceof ChatResponseError && error.status === 429) return { kind: 'tooMany' };
  if (error instanceof ChatResponseError && error.status === 500) return { kind: 'unavailable' };
  return { kind: 'failed' };
};

/**
 * 送れなかった発言を、待っているあいだに打った文の前に戻す。
 * textarea の maxLength はコードから入れた値を切らないため、同じ数え方（UTF-16 のコード単位）で上限に収める。
 * 切り口でサロゲートペアの片方だけを残さない
 */
const restoreFailedInput = (failed: string, current: string): string => {
  const restored = current ? `${failed}\n${current}` : failed;
  if (restored.length <= CHAT_USER_MAX_LENGTH) return restored;
  const cut = restored.slice(0, CHAT_USER_MAX_LENGTH);
  return /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut;
};

/** 位置をスタイルにする。top のときは、画面の下からの距離を上からの距離に直す（fixed の 100% は画面の高さ） */
const placementStyle = (p: ChatPlacement): CSSProperties => ({
  left: `${p.left}px`,
  width: `${p.width}px`,
  maxHeight: `${p.maxHeight}px`,
  ...(p.edge === 'bottom' ? { bottom: `${p.y}px` } : { top: `calc(100% - ${p.y}px)` }),
  ...(p.tailX === null ? {} : { '--tail-x': `${p.tailX}px` }),
});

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
 * 履歴はこのコンポーネントの state だけに持ち、閉じると消える（開くたびに新しいおしゃべりになる）。
 * 送るのは直近の CHAT_MAX_MESSAGES 件（10 往復）だけ。返事を受け取れなかったときは、送った発言を履歴から外して入力欄の先頭に戻す
 * （user が続く履歴はサーバーが 400 で弾くため。待っているあいだに打った文はその後ろに残す）。閉じたら（アンマウント）、待っている返事の取得を取り消す
 */
export function MascotChat({ anchor, inputRef, onFace, onClose }: MascotChatProps) {
  const titleId = useId();
  const inputId = useId();
  const counterId = useId();
  const logRef = useRef<HTMLOListElement>(null);
  const nextIdRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [input, setInput] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ChatError | null>(null);
  // 読み上げる最新の返事（読み上げ用の器は常に置き、中身だけを差し替える）
  const [announcement, setAnnouncement] = useState<Entry | null>(null);

  // 開いたら入力欄へフォーカスを移す。閉じたら（アンマウント）待っている取得を取り消す
  useEffect(() => {
    inputRef.current?.focus();
    return () => abortRef.current?.abort();
  }, [inputRef]);

  // 発言が増えたら、いちばん下（新しい発言）まで送る
  // biome-ignore lint/correctness/useExhaustiveDependencies: 発言の数と待っている状態が変わったときにだけ送る
  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [entries.length, pending]);

  const trimmed = input.trim();
  const canSend = trimmed.length > 0 && !pending;

  const send = async () => {
    if (!canSend) return;
    const userEntry: Entry = { id: nextIdRef.current++, role: 'user', content: trimmed };
    const sent = [...entries, userEntry];
    setEntries(sent);
    setInput('');
    setError(null);
    setPending(true);
    onFace('chatWait');

    const controller = new AbortController();
    abortRef.current = controller;
    // 返事が来ないまま待たせ続けないよう、CHAT_TIMEOUT_MS で取り消して失敗として知らせる。
    // AbortSignal.any・AbortSignal.timeout で組むと、Next.js の対象ブラウザ（Safari 16.4 など）で any が使えないため、
    // 同じ controller をタイマーで止め、閉じたときの取り消しと見分けるために印を付ける
    let timedOut = false;
    const timer = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, CHAT_TIMEOUT_MS);
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: sent.slice(-CHAT_MAX_MESSAGES).map(({ role, content }) => ({ role, content })),
        }),
        signal: controller.signal,
      });
      if (!res.ok) throw new ChatResponseError(res.status);
      const data: unknown = await res.json();
      const reply = (data as { reply?: unknown } | null)?.reply;
      if (typeof reply !== 'string' || !reply.trim()) {
        throw new Error('/api/chat returned no reply');
      }

      const replyEntry: Entry = { id: nextIdRef.current++, role: 'assistant', content: reply };
      setEntries([...sent, replyEntry]);
      setAnnouncement(replyEntry);
      onFace('chatReply');
    } catch (cause) {
      // 閉じて取り消したときは何もしない（もう表示していない）。時間切れは失敗として知らせる
      if (controller.signal.aborted && !timedOut) return;
      // 原因（ステータス・通信エラー）を後から追えるよう残す。発言の中身は含めない
      console.warn('[MascotChat] /api/chat から返事を受け取れませんでした', cause);
      setEntries(entries);
      setInput((current) => restoreFailedInput(trimmed, current));
      setError(errorFor(cause));
      onFace('chatError');
    } finally {
      window.clearTimeout(timer);
      if (abortRef.current === controller) abortRef.current = null;
      // 閉じて取り消したあと（アンマウント後）の更新は React が無視する
      setPending(false);
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void send();
  };

  // Enter で送り、Shift+Enter で改行する。変換を確定する Enter では送らない
  // （Safari は確定の Enter を isComposing: false で送るため、keyCode 229 でも見分ける）
  const handleInputKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey) return;
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    void send();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDialogElement>) => {
    if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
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
          マスコットとおしゃべり
        </p>
        <button type="button" className={styles.close} aria-label="閉じる" onClick={onClose}>
          <FontAwesomeIcon icon={faXmark} />
        </button>
      </div>
      <ol ref={logRef} className={styles.log}>
        <li className={styles.assistant}>
          <span className="sr-only">マスコット：</span>
          {GREETING}
        </li>
        {entries.map((entry) => (
          <li key={entry.id} className={entry.role === 'user' ? styles.user : styles.assistant}>
            <span className="sr-only">{entry.role === 'user' ? 'あなた：' : 'マスコット：'}</span>
            {entry.content}
          </li>
        ))}
        {pending && (
          <li className={styles.assistant}>
            <span className="sr-only">マスコット：</span>
            <span className={styles.thinking}>考え中…</span>
          </li>
        )}
      </ol>
      {/* 返事を読み上げる。器は常に置き、中身だけを差し替える（後から器ごと足すと読み上げられないことがある） */}
      <div aria-live="polite" className="sr-only">
        {/* 発言ごとに key を変えて要素を入れ替える。同じ文の返事が続いても、文字が変わらないと読み上げられないため */}
        {announcement && <span key={announcement.id}>{announcement.content}</span>}
      </div>
      <div role="status" className={styles.status}>
        {error?.kind === 'unauthorized' && (
          <p className={styles.error}>
            ログイン状態を確認できませんでした。ログインし直してください。
            <Link href={error.loginHref}>ログインページへ</Link>
          </p>
        )}
        {error?.kind === 'tooMany' && (
          <p className={styles.error}>
            たくさんお話ししたから、少し休ませてね。ちょっと待ってから、また話しかけて！
          </p>
        )}
        {error?.kind === 'unavailable' && (
          <p className={styles.error}>いまはお話しできないみたい。また今度話しかけてね。</p>
        )}
        {error?.kind === 'failed' && (
          <p className={styles.error}>うまく話せなかったみたい。もう一度送ってみてね。</p>
        )}
      </div>
      <form className={styles.form} onSubmit={handleSubmit}>
        <label htmlFor={inputId} className="sr-only">
          マスコットに話しかける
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
