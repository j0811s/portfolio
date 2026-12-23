/**
 * マスコットのチャットのやりとりの形と上限。
 * クライアント（useMascotConversation）とサーバー（POST /api/chat）で共有し、ルールの乖離を防ぐ。
 */

/** 1 件の発言。user が話しかけた側、assistant がマスコットの返事 */
export type ChatMessage = { role: 'user' | 'assistant'; content: string };

/** 1 回の入力の上限（前後の空白を除いた文字数。textarea の maxLength と同じく UTF-16 のコード単位で数える） */
export const CHAT_USER_MAX_LENGTH = 500;

/**
 * 返事 1 件の上限（コードポイントで数える。絵文字などのサロゲートペアも 1 文字）。
 * サーバーは truncateAssistantContent でこれより長い返事を切り詰めて返す（次の送信で履歴として戻ってきても通るように）
 */
export const CHAT_ASSISTANT_MAX_LENGTH = 2000;

/** 返事を CHAT_ASSISTANT_MAX_LENGTH（コードポイント）に切り詰める。サロゲートペアの途中では切らない */
export const truncateAssistantContent = (content: string): string =>
  // コードポイントの数は UTF-16 のコード単位の数を超えないので、短ければ数えずに返す
  content.length <= CHAT_ASSISTANT_MAX_LENGTH
    ? content
    : Array.from(content).slice(0, CHAT_ASSISTANT_MAX_LENGTH).join('');

/**
 * 1 回に送る発言の数の上限。直近の 10 往復ぶん（新しい入力を含めて user が 10 件、その間の返事が 9 件）。
 * クライアントはこれより古い発言を送らず、サーバーはこれを超えたら 400 を返す
 */
export const CHAT_MAX_MESSAGES = 19;

export type ChatValidationResult =
  | { ok: true; value: { messages: ChatMessage[] } }
  | { ok: false; error: string };

/**
 * 未検証のリクエストボディを、チャットの履歴として検証する。
 *
 * 発言は user から始まって user で終わり、user と assistant が交互に並ぶ（Messages API の会話の形）。
 * user の発言は前後の空白を除いた値にして返す。エラーメッセージには入力値を含めない。
 */
export const validateChat = (body: unknown): ChatValidationResult => {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { ok: false, error: 'Invalid request body' };
  }

  const raw = (body as Record<string, unknown>).messages;
  if (!Array.isArray(raw) || raw.length === 0) {
    return { ok: false, error: 'messages are required' };
  }
  if (raw.length > CHAT_MAX_MESSAGES) {
    return { ok: false, error: 'Too many messages' };
  }
  // 交互に並び、user で終わるなら、長さは必ず奇数になる
  if (raw.length % 2 === 0) {
    return { ok: false, error: 'messages must end with a user message' };
  }

  const messages: ChatMessage[] = [];
  for (const [index, item] of raw.entries()) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      return { ok: false, error: 'Invalid message' };
    }
    const { role, content } = item as Record<string, unknown>;
    const expected = index % 2 === 0 ? 'user' : 'assistant';
    if (role !== expected) {
      return { ok: false, error: 'messages must alternate between user and assistant' };
    }
    if (typeof content !== 'string') {
      return { ok: false, error: 'content must be a string' };
    }
    // Messages API は空の発言を受け付けないため、空白だけの発言も弾く
    const trimmed = content.trim();
    if (!trimmed) {
      return { ok: false, error: 'content must not be empty' };
    }
    if (expected === 'user' && trimmed.length > CHAT_USER_MAX_LENGTH) {
      return { ok: false, error: 'user message is too long' };
    }
    // 切り詰め（truncateAssistantContent）と同じく、コードポイントで数える
    if (expected === 'assistant' && truncateAssistantContent(content) !== content) {
      return { ok: false, error: 'assistant message is too long' };
    }
    messages.push({ role: expected, content: expected === 'user' ? trimmed : content });
  }

  return { ok: true, value: { messages } };
};
