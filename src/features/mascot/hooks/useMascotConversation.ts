import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import type { ChatFaceEvent } from '@/src/features/mascot/libs/faceController';
import {
  CHAT_MAX_MESSAGES,
  CHAT_USER_MAX_LENGTH,
  type ChatMessage,
} from '@/src/libs/chat/validateChat';

/** 並べる発言。key に使う番号と、発言した時刻（エポックミリ秒）を持つ（送るときは role と content だけにする） */
export type ChatEntry = ChatMessage & { id: number; at: number };

/**
 * 返事を受け取れなかった理由。unauthorized はログインの期限切れなど（/api/chat が 401）。
 * unavailable はサーバーの設定の誤り（500。キーの誤りなど）で、送り直しても直らない
 */
export type ChatErrorReason =
  | { kind: 'unauthorized'; loginHref: string }
  | { kind: 'tooMany' }
  | { kind: 'unavailable' }
  | { kind: 'failed' };

export type ChatError = ChatErrorReason & { at: number };

const ERROR_TEXT: Record<ChatErrorReason['kind'], string> = {
  unauthorized: 'ログイン状態を確認できませんでした。ログインし直してください。',
  tooMany: 'たくさんお話ししたから、少し休ませてね。ちょっと待ってから、また話しかけて！',
  unavailable: 'いまはお話しできないみたい。また今度話しかけてね。',
  failed: 'うまく話せなかったみたい。もう一度送ってみてね。',
};

/** 返事を受け取れなかった理由の文（ログインページへのリンクも出すなら ChatErrorMessage） */
export const chatErrorText = (error: ChatErrorReason): string => ERROR_TEXT[error.kind];

export type MascotConversation = {
  /** 送った発言と返事（あいさつは含まない）。返事を受け取れなかった発言は外す */
  entries: readonly ChatEntry[];
  input: string;
  setInput: (value: string) => void;
  /** 返事を待っている */
  pending: boolean;
  /** 最後の送信の失敗。次に送ると消える */
  error: ChatError | null;
  /** 最新の返事。同じ文の返事が続いても id が変わる */
  latestReply: ChatEntry | null;
  canSend: boolean;
  send: () => Promise<void>;
};

type MascotConversationOptions = {
  onFace: (event: ChatFaceEvent) => void;
  /**
   * 送れなかった発言を入力欄に戻すとき、待っているあいだに打った文との間に挟む文字。
   * 改行を持てない 1 行の入力欄（input）では空白にする（改行は DOM が捨てるので、state と食い違う）
   */
  restoreSeparator: '\n' | ' ';
};

/** マスコットの最初のあいさつ（画面に出すだけで、送る履歴には入れない） */
export const CHAT_GREETING =
  'こんにちは、ナビだよ！このサイトの案内や、ちょっとしたおしゃべりができるよ。';

/**
 * 返事を待つ上限（ミリ秒）。サーバーの API の打ち切り（20 秒 × 再試行 1 回）より長くし、
 * FaceController の chatWait の表示時間（60 秒）より短くする（読み込み中の顔はこの失敗の chatError で終わる）
 */
const CHAT_TIMEOUT_MS = 45_000;

/** /api/chat が 200 以外を返したことを表す */
class ChatResponseError extends Error {
  override name = 'ChatResponseError';
  constructor(readonly status: number) {
    super(`/api/chat responded ${status}`);
  }
}

const reasonFor = (error: unknown): ChatErrorReason => {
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
 * 入力欄の maxLength はコードから入れた値を切らないため、同じ数え方（UTF-16 のコード単位）で上限に収める。
 * 切り口でサロゲートペアの片方だけを残さない
 */
const restoreFailedInput = (failed: string, current: string, separator: string): string => {
  const restored = current ? `${failed}${separator}${current}` : failed;
  if (restored.length <= CHAT_USER_MAX_LENGTH) return restored;
  const cut = restored.slice(0, CHAT_USER_MAX_LENGTH);
  return /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut;
};

/**
 * 変換中のキーか（変換を確定する Enter・取り消す Escape など）。
 * Safari は確定の Enter を isComposing: false で送るため、keyCode 229 でも見分ける
 */
export const isComposingKey = (event: KeyboardEvent): boolean =>
  event.nativeEvent.isComposing || event.keyCode === 229;

/** 発言を送る Enter か。Shift+Enter（改行）と、変換を確定する Enter では送らない */
export const isSendKey = (event: KeyboardEvent): boolean =>
  event.key === 'Enter' && !event.shiftKey && !isComposingKey(event);

/**
 * マスコットとの会話（POST /api/chat）。左下のマスコットの吹き出し（MascotChat）と、ナビの部屋のチャットログが使う。
 *
 * 履歴は使う側のコンポーネントの state だけに持ち、外れると消える。
 * 送るのは直近の CHAT_MAX_MESSAGES 件（10 往復）だけ。返事を受け取れなかったときは、送った発言を履歴から外して入力欄の先頭に戻す
 * （user が続く履歴はサーバーが 400 で弾くため。待っているあいだに打った文はその後ろに残す）。
 * 使う側が外れたら（アンマウント）、待っている返事の取得を取り消す
 */
export function useMascotConversation({
  onFace,
  restoreSeparator,
}: MascotConversationOptions): MascotConversation {
  const nextIdRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const [entries, setEntries] = useState<ChatEntry[]>([]);
  const [input, setInput] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ChatError | null>(null);
  const [latestReply, setLatestReply] = useState<ChatEntry | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const trimmed = input.trim();
  const canSend = trimmed.length > 0 && !pending;

  const send = async () => {
    if (!canSend) return;
    const userEntry: ChatEntry = {
      id: nextIdRef.current++,
      at: Date.now(),
      role: 'user',
      content: trimmed,
    };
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

      const replyEntry: ChatEntry = {
        id: nextIdRef.current++,
        at: Date.now(),
        role: 'assistant',
        content: reply,
      };
      setEntries([...sent, replyEntry]);
      setLatestReply(replyEntry);
      onFace('chatReply');
    } catch (cause) {
      // 閉じて取り消したときは何もしない（もう表示していない）。時間切れは失敗として知らせる
      if (controller.signal.aborted && !timedOut) return;
      // 原因（ステータス・通信エラー）を後から追えるよう残す。発言の中身は含めない
      console.warn('[MascotChat] /api/chat から返事を受け取れませんでした', cause);
      setEntries(entries);
      setInput((current) => restoreFailedInput(trimmed, current, restoreSeparator));
      setError({ ...reasonFor(cause), at: Date.now() });
      onFace('chatError');
    } finally {
      window.clearTimeout(timer);
      if (abortRef.current === controller) abortRef.current = null;
      // 閉じて取り消したあと（アンマウント後）の更新は React が無視する
      setPending(false);
    }
  };

  return { entries, input, setInput, pending, error, latestReply, canSend, send };
}
