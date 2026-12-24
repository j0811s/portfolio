const ROOM_PATH = '/room/';

/** 部屋から移った先のページの中身が出ているか（部屋も、読み込み中の表示も残っていない） */
export const isPageShown = (): boolean =>
  window.location.pathname !== ROOM_PATH &&
  document.querySelector('[data-navi]') === null &&
  document.querySelector('[data-loading-board]') === null;
