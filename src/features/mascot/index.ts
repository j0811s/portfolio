// クライアントの部品（ナビの部屋）から読み込むバレル。フック（useMascotFaces）などブラウザでしか使えないものを出すため、
// Server Component（レイアウト・404）は読み込まず、components/MascotClient を直接読み込む。
// このバレルを 'use client' にするとサーバーからは読めるが、下の部品がすべてログイン後のページの最初の JavaScript に入る
export { MascotClient } from './components/MascotClient';

// ナビの部屋（src/features/room）と共有する部品。部屋は左下のマスコットと同じレンダラー・表情・チャット欄でナビを出す
export { MascotChatBridge } from './components/chatBridge';
export { MascotChat } from './components/MascotChat';
export { whenIdle } from './components/whenIdle';
export { useMascotFaces } from './hooks/useMascotFaces';
export {
  type ChatAnchor,
  placeChatPanel,
  placementStyle,
  sameChatAnchor,
} from './libs/chatPlacement';
export type { FaceController } from './libs/faceController';
export type { MarkName } from './libs/faces';
export { devicePxPerDot } from './libs/grid';
export type { NaviPose } from './libs/pose';
export type { DotLight, Gain } from './libs/shade';
export { warnOnce } from './libs/warnOnce';
// 型だけを出す。three を含む本体は、使う側が import() でブラウザが空いてから読み込む（ここから値を出すと three が先に読み込まれる）
export type { RobotRenderer } from './renderer/RobotRenderer';
