import { describe, expect, it } from 'vitest';
import {
  CHAT_ASSISTANT_MAX_LENGTH,
  CHAT_MAX_MESSAGES,
  CHAT_USER_MAX_LENGTH,
  type ChatMessage,
  validateChat,
} from '@/src/libs/chat/validateChat';

/** user から始まり user で終わる、交互の履歴を n 件作る */
const history = (n: number): ChatMessage[] =>
  Array.from({ length: n }, (_, i) => ({
    role: i % 2 === 0 ? 'user' : 'assistant',
    content: `発言${i}`,
  }));

const expectRejected = (body: unknown) => {
  const result = validateChat(body);
  expect(result.ok).toBe(false);
  return result;
};

describe('validateChat', () => {
  it('user 1 件だけの履歴を通す', () => {
    expect(validateChat({ messages: [{ role: 'user', content: 'こんにちは' }] })).toEqual({
      ok: true,
      value: { messages: [{ role: 'user', content: 'こんにちは' }] },
    });
  });

  it(`交互に並んだ ${CHAT_MAX_MESSAGES} 件（直近 10 往復）まで通す`, () => {
    const result = validateChat({ messages: history(CHAT_MAX_MESSAGES) });
    expect(result).toEqual({ ok: true, value: { messages: history(CHAT_MAX_MESSAGES) } });
  });

  it(`${CHAT_MAX_MESSAGES} 件を超えたら弾く`, () => {
    expectRejected({ messages: history(CHAT_MAX_MESSAGES + 2) });
  });

  it('user の発言は前後の空白を除いて返し、assistant の発言はそのまま返す', () => {
    const result = validateChat({
      messages: [
        { role: 'user', content: '  やあ\n' },
        { role: 'assistant', content: ' こんにちは！ ' },
        { role: 'user', content: '\tげんき？ ' },
      ],
    });
    expect(result).toEqual({
      ok: true,
      value: {
        messages: [
          { role: 'user', content: 'やあ' },
          { role: 'assistant', content: ' こんにちは！ ' },
          { role: 'user', content: 'げんき？' },
        ],
      },
    });
  });

  it(`user の発言は空白を除いて ${CHAT_USER_MAX_LENGTH} 文字まで`, () => {
    const max = 'あ'.repeat(CHAT_USER_MAX_LENGTH);
    expect(validateChat({ messages: [{ role: 'user', content: ` ${max} ` }] }).ok).toBe(true);
    expectRejected({ messages: [{ role: 'user', content: `${max}あ` }] });
  });

  it(`assistant の発言は ${CHAT_ASSISTANT_MAX_LENGTH} 文字まで`, () => {
    const at = (content: string) => ({
      messages: [
        { role: 'user', content: 'a' },
        { role: 'assistant', content },
        { role: 'user', content: 'b' },
      ],
    });
    expect(validateChat(at('あ'.repeat(CHAT_ASSISTANT_MAX_LENGTH))).ok).toBe(true);
    expectRejected(at('あ'.repeat(CHAT_ASSISTANT_MAX_LENGTH + 1)));
    // サロゲートペアは 1 文字と数える（サーバーが切り詰めた返事と同じ数え方）
    expect(validateChat(at('🤖'.repeat(CHAT_ASSISTANT_MAX_LENGTH))).ok).toBe(true);
    expectRejected(at('🤖'.repeat(CHAT_ASSISTANT_MAX_LENGTH + 1)));
  });

  it.each([
    ['null', null],
    ['配列', []],
    ['文字列', 'text'],
    ['messages が無い', {}],
    ['messages が配列でない', { messages: 'こんにちは' }],
    ['messages が空', { messages: [] }],
  ])('形が違うボディ（%s）は弾く', (_, body) => {
    expectRejected(body);
  });

  it.each([
    ['assistant から始まる', [{ role: 'assistant', content: 'a' }]],
    [
      'assistant で終わる',
      [
        { role: 'user', content: 'a' },
        { role: 'assistant', content: 'b' },
      ],
    ],
    [
      'user が続く',
      [
        { role: 'user', content: 'a' },
        { role: 'user', content: 'b' },
        { role: 'user', content: 'c' },
      ],
    ],
    [
      '知らない role',
      [
        { role: 'user', content: 'a' },
        { role: 'system', content: 'b' },
        { role: 'user', content: 'c' },
      ],
    ],
  ])('交互でない履歴（%s）は弾く', (_, messages) => {
    expectRejected({ messages });
  });

  it.each([
    ['数値', 1],
    ['null', null],
    ['配列', ['こんにちは']],
    ['空白だけ', ' \n\t'],
    ['空文字', ''],
  ])('発言の中身が %s なら弾く', (_, content) => {
    expectRejected({ messages: [{ role: 'user', content }] });
  });

  it('発言がオブジェクトでなければ弾く', () => {
    expectRejected({ messages: ['こんにちは'] });
  });

  it('エラーメッセージに入力値を含めない', () => {
    const secret = 'ひみつのことば';
    const result = expectRejected({ messages: [{ role: 'user', content: secret.repeat(100) }] });
    expect(JSON.stringify(result)).not.toContain(secret);
  });
});
