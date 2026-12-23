import { atom } from 'jotai';

/**
 * ドロワーを開いたページのパス（閉じているときは null）。
 * 開いているかは今のパスと比べて決める。ルートグループをまたいでページを移るとヘッダーが作り直され、
 * 真偽値で持つと、移った先の新しいドロワーが開いたまま始まっていた
 */
export const drawerOpenedAtAtom = atom<string | null>(null);
