import type { MarkName } from './faces';

/** 横向きの段階（−2: 左、0: 正面、2: 右） */
export type TurnStep = -2 | 0 | 2;

/**
 * RobotRenderer が描くナビの姿。出かける流れ（TripController）と部屋（RoomController）が返す。
 * レンダラーは姿の出どころを知らず、描くたびに呼び出し側から受け取る
 */
export type NaviPose = {
  /**
   * 入れ物の基準の位置（RobotRenderer.setBase で伝えた位置）からのずれ。CSS px、右・上が正。
   * レンダラーは向きの計算に使う中心の位置をこの分だけずらす（入れ物を動かすのは呼び出し側）
   */
  x: number;
  y: number;
  /**
   * 体の向き。横向きの段階か、'back'（半回転して背中を見せ、顔の画面を描かない。動きを減らす設定でも同じ）。
   * null ならポインターの方を向く。寝転ぶ（lying）ときは使わない
   */
  facing: TurnStep | 'back' | null;
  /** 足を交互に上げて歩く */
  walking: boolean;
  /** つままれてジタバタする（walking のとき、足を歩くときより速く動かす） */
  struggling: boolean;
  /** 眠っている（目を閉じる） */
  asleep: boolean;
  /** 体ごと 90 度倒れて寝転ぶ */
  lying: boolean;
  /** 目をきょろきょろさせる */
  lookAround: boolean;
  face: 'smile' | 'surprise' | 'wink' | 'sleepy' | 'shy' | 'dizzy' | null;
  mark: MarkName | null;
};

/** 描くたびにレンダラーが姿の出どころへ渡す、今のキャンバスの大きさと設定 */
export type PoseFrame = {
  /** キャンバスの実際の CSS の大きさ（小数の dpr では名目の 80 / 60 と違う） */
  size: number;
  reduced: boolean;
};

/** 描くたびに今の姿を返す。出かける流れ（Mascot）と部屋（Room）がそれぞれの状態機械から作る */
export type PoseSource = (now: number, frame: PoseFrame) => NaviPose;
