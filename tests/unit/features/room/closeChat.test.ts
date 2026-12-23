import { afterEach, describe, expect, it, vi } from 'vitest';
import { type FaceController, MascotChatBridge } from '@/src/features/mascot';
import { closeChat } from '@/src/features/room/components/mountRoom';

/** 部屋・開く要素（ボタン）・チャット欄（dialog の中の入力欄）を置き、ボタンから欄を開いて入力欄にフォーカスがある状態にする */
const openFromButton = () => {
  const root = document.createElement('section');
  root.tabIndex = 0;
  const opener = document.createElement('button');
  root.append(opener);
  const dialog = document.createElement('dialog');
  dialog.open = true;
  const input = document.createElement('textarea');
  dialog.append(input);
  document.body.append(root, dialog);

  const talker = { talk: vi.fn(() => true), endTalk: vi.fn() };
  const faces = { request: vi.fn() } as unknown as FaceController;
  const chat = new MascotChatBridge(talker, faces);
  chat.publish({ x: 0, y: 0 }, 0, 80, { w: 1280, h: 736 });
  (chat.inputRef as { current: HTMLTextAreaElement | null }).current = input;
  opener.focus();
  chat.open();
  input.focus();
  return { root, opener, input, chat };
};

describe('closeChat', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('開いた要素が残っていれば、そこへフォーカスを戻す', () => {
    const { root, opener, chat } = openFromButton();
    closeChat(chat, root);
    expect(chat.getAnchor()).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('開いた要素が消えていて、フォーカスが欄に残るなら、部屋へ移す', () => {
    const { root, opener, input, chat } = openFromButton();
    opener.remove();
    expect(document.activeElement).toBe(input);
    closeChat(chat, root);
    expect(document.activeElement).toBe(root);
  });

  it('開いていなければ何もしない', () => {
    const { root, opener, chat } = openFromButton();
    closeChat(chat, root);
    opener.blur();
    closeChat(chat, root);
    expect(document.activeElement).toBe(document.body);
  });
});
