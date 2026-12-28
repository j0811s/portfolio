// ナビの部屋（src/features/room）と共有する部品。部屋は左下のマスコットと同じレンダラー・表情・会話の流れでナビを出す
export { ChatErrorMessage } from './components/ChatErrorMessage';
export { whenIdle } from './components/whenIdle';
export {
  CHAT_GREETING,
  type ChatEntry,
  type ChatError,
  chatErrorText,
  isComposingKey,
  isSendKey,
  useMascotConversation,
} from './hooks/useMascotConversation';
export { useMascotFaces } from './hooks/useMascotFaces';
export {
  CHAT_PANEL_MARGIN,
  type ChatAnchor,
  placeChatPanel,
  placementStyle,
  sameChatAnchor,
} from './libs/chatPlacement';
export type { ChatFaceEvent, FaceController } from './libs/faceController';
export type { MarkName } from './libs/faces';
export type { NaviPose } from './libs/pose';
export { floorGain, type Gain } from './libs/shade';
export { warnOnce } from './libs/warnOnce';
// 型だけを出す。three を含む本体は、使う側が import() でブラウザが空いてから読み込む（ここから値を出すと three が先に読み込まれる）
export type { RobotRenderer } from './renderer/RobotRenderer';
