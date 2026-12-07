import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  IDLE_FALLBACK_DELAY_MS,
  MascotClient,
} from '@/src/features/mascot/components/MascotClient';

// three を読み込まないよう、dynamic で読み込む部品を目印の要素に置き換える
vi.mock('next/dynamic', () => ({
  default: () => () => <div data-testid="mascot" />,
}));

describe('MascotClient', () => {
  afterEach(() => {
    // 差し替えた requestIdleCallback などを戻す前にアンマウントする
    cleanup();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('ブラウザが空くまでマスコットを読み込まない（待つのは最大 2 秒）', () => {
    let idle: (() => void) | undefined;
    const requestIdleCallback = vi.fn((callback: () => void) => {
      idle = callback;
      return 7;
    });
    vi.stubGlobal('requestIdleCallback', requestIdleCallback);
    vi.stubGlobal('cancelIdleCallback', vi.fn());

    render(<MascotClient />);
    expect(screen.queryByTestId('mascot')).toBeNull();
    expect(requestIdleCallback).toHaveBeenCalledWith(expect.any(Function), { timeout: 2000 });

    act(() => idle?.());
    expect(screen.getByTestId('mascot')).toBeTruthy();
  });

  it('アンマウントしたら待つのをやめる', () => {
    const cancelIdleCallback = vi.fn();
    vi.stubGlobal(
      'requestIdleCallback',
      vi.fn(() => 7)
    );
    vi.stubGlobal('cancelIdleCallback', cancelIdleCallback);

    const { unmount } = render(<MascotClient />);
    unmount();
    expect(cancelIdleCallback).toHaveBeenCalledWith(7);
  });

  // WebKit には requestIdleCallback が無い。以前は setTimeout(1) ですぐに読み込み、
  // ページ本体のハイドレーションが three の読み込みを待たされて、その間の検索欄への入力が失われていた
  it('requestIdleCallback が無いブラウザでは、すぐには読み込まず、load の後に少し待ってから読み込む', () => {
    vi.useFakeTimers();
    vi.stubGlobal('requestIdleCallback', undefined);

    const { unmount } = render(<MascotClient />);
    act(() => vi.advanceTimersByTime(IDLE_FALLBACK_DELAY_MS - 1));
    expect(screen.queryByTestId('mascot')).toBeNull();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByTestId('mascot')).toBeTruthy();
    unmount();
  });

  it('requestIdleCallback が無いブラウザで、まだ load の前なら load を待ってから数え始める', () => {
    vi.useFakeTimers();
    vi.stubGlobal('requestIdleCallback', undefined);
    const readyState = vi.spyOn(document, 'readyState', 'get').mockReturnValue('interactive');

    const { unmount } = render(<MascotClient />);
    act(() => vi.advanceTimersByTime(IDLE_FALLBACK_DELAY_MS * 5));
    expect(screen.queryByTestId('mascot')).toBeNull();

    readyState.mockReturnValue('complete');
    act(() => {
      window.dispatchEvent(new Event('load'));
    });
    act(() => vi.advanceTimersByTime(IDLE_FALLBACK_DELAY_MS - 1));
    expect(screen.queryByTestId('mascot')).toBeNull();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByTestId('mascot')).toBeTruthy();
    unmount();
    readyState.mockRestore();
  });

  it('requestIdleCallback が無いブラウザでも、アンマウントしたら読み込まない', () => {
    vi.useFakeTimers();
    vi.stubGlobal('requestIdleCallback', undefined);
    const clearTimeout = vi.spyOn(window, 'clearTimeout');

    const { unmount } = render(<MascotClient />);
    unmount();
    expect(clearTimeout).toHaveBeenCalled();
    clearTimeout.mockRestore();
  });

  it('requestIdleCallback が無いブラウザで、load の前にアンマウントしたら、load の後も読み込まない', () => {
    vi.useFakeTimers();
    vi.stubGlobal('requestIdleCallback', undefined);
    const readyState = vi.spyOn(document, 'readyState', 'get').mockReturnValue('interactive');
    const removeEventListener = vi.spyOn(window, 'removeEventListener');

    const { unmount } = render(<MascotClient />);
    unmount();
    expect(removeEventListener).toHaveBeenCalledWith('load', expect.any(Function));
    removeEventListener.mockRestore();
    readyState.mockRestore();
  });
});
