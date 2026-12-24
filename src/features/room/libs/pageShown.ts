const ROOM_PATH = '/room/';

export const isPageShown = (): boolean =>
  window.location.pathname !== ROOM_PATH &&
  document.querySelector('[data-navi]') === null &&
  document.querySelector('[data-loading-board]') === null;
