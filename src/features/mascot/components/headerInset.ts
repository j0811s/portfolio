import { headerInset, type Viewport } from '@/src/features/mascot/libs/placement';

/** 上端のヘッダーに覆われている高さを測る（ヘッダーが無いページでは 0） */
const measureHeaderInset = (): number => {
  const header = document.querySelector('[data-global-header]');
  return headerInset(header ? header.getBoundingClientRect().bottom : null, window.innerHeight);
};

export type HeaderInsetWatcher = {
  /**
   * 家を決める画面の大きさ。幅は RobotRenderer と同じく、スクロールバーの溝を除いた html の offsetWidth。
   * 高さはヘッダーに覆われた分を除く（ヘッダーの裏に家を置かない・投げてもヘッダーの下端で跳ね返る・覗く高さもヘッダーの下まで）
   */
  viewport: () => Viewport;
  /** 測り直す（画面の大きさが変わったとき） */
  remeasure: () => void;
  /** 見張りをやめる */
  disconnect: () => void;
};

/**
 * ヘッダーに覆われている高さを測って持ち、ヘッダーの大きさが変わったら測り直して onChange を呼ぶ。
 * ヘッダーの高さは画面の幅（padding が clamp）や文字の大きさで変わり、resize が来ない変化（フォントの読み込みなど）もあるため
 * ResizeObserver で見張る
 */
export function watchHeaderInset(onChange: () => void): HeaderInsetWatcher {
  let inset = measureHeaderInset();
  const header = document.querySelector('[data-global-header]');
  const observer =
    header && typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => {
          const next = measureHeaderInset();
          if (next === inset) return;
          inset = next;
          onChange();
        })
      : null;
  if (header) observer?.observe(header);

  return {
    viewport: () => ({
      w: document.documentElement.offsetWidth,
      h: Math.max(0, window.innerHeight - inset),
    }),
    remeasure: () => {
      inset = measureHeaderInset();
    },
    disconnect: () => observer?.disconnect(),
  };
}
