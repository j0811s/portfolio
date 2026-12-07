type ClickEvent = Pick<
  MouseEvent,
  'button' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey' | 'defaultPrevented' | 'target'
>;

type CurrentLocation = { origin: string; pathname: string; search: string };

/**
 * クリックがサイト内の別ページへの通常の遷移かを判定する。
 * 主ボタン以外・修飾キー・defaultPrevented・download / target 属性つき・外部オリジン・
 * 同じ pathname と search（ハッシュだけの違いを含む）へのリンクは false。
 */
export function isInternalNavigationClick(event: ClickEvent, current: CurrentLocation): boolean {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
    return false;
  if (event.defaultPrevented) return false;

  const target = event.target;
  if (!(target instanceof Element)) return false;
  const anchor = target.closest('a[href]');
  if (!anchor) return false;
  if (anchor.hasAttribute('download')) return false;
  if (anchor.getAttribute('target')) return false;

  let url: URL;
  try {
    url = new URL(anchor.getAttribute('href') ?? '', current.origin + current.pathname);
  } catch {
    return false;
  }
  if (url.origin !== current.origin) return false;
  return !(url.pathname === current.pathname && url.search === current.search);
}

/** 長いページ（画面の 1.5 倍以上）の一番下まで来て、まだ出していないときだけ true */
export function shouldShowHeart(s: {
  scrollY: number;
  innerHeight: number;
  scrollHeight: number;
  alreadyShown: boolean;
}): boolean {
  return (
    !s.alreadyShown &&
    s.scrollHeight >= s.innerHeight * 1.5 &&
    s.scrollY + s.innerHeight >= s.scrollHeight - 4
  );
}
