import { afterEach, describe, expect, it, vi } from 'vitest';
import { swRegisterScript } from '@/src/libs/pwa/registerServiceWorker';

/** テストごとにスクリプトが登録した load のハンドラー（jsdom の window はファイル内で共有されるため、後片付けで外す） */
let loadHandlers: EventListener[] = [];

/**
 * layout.tsx が埋め込む文字列そのものを実行し、登録された load のハンドラーを返す。
 * window に load を発火すると前のテストのハンドラーまで動くため、捕まえたハンドラーを直接呼ぶ。
 */
const runScript = () => {
  const addEventListener = vi.spyOn(window, 'addEventListener');
  new Function(swRegisterScript)();
  const handlers = addEventListener.mock.calls
    .filter(([type]) => type === 'load')
    .map(([, handler]) => handler as EventListener);
  addEventListener.mockRestore();
  loadHandlers.push(...handlers);
  return {
    fireLoad: () => {
      for (const handler of handlers) handler(new Event('load'));
    },
  };
};

const stubServiceWorker = (register: () => Promise<unknown>) => {
  const registerMock = vi.fn(register);
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { register: registerMock },
  });
  return registerMock;
};

afterEach(() => {
  for (const handler of loadHandlers) window.removeEventListener('load', handler);
  loadHandlers = [];
  vi.restoreAllMocks();
  // jsdom の navigator には serviceWorker が無いので、テストで足したものを消す
  Reflect.deleteProperty(navigator, 'serviceWorker');
});

describe('swRegisterScript', () => {
  it('load の後に /sw.js を登録し、成功したら警告を出さない', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const register = stubServiceWorker(async () => ({}));

    const { fireLoad } = runScript();
    expect(register).not.toHaveBeenCalled();

    fireLoad();
    expect(register).toHaveBeenCalledOnce();
    expect(register).toHaveBeenCalledWith('/sw.js');
    // register の Promise が解決したあとも警告が出ないこと
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(warn).not.toHaveBeenCalled();
  });

  it('登録に失敗したら握りつぶさず、console.warn に原因を残す（例外は外に出さない）', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const error = new TypeError('Failed to register a ServiceWorker');
    stubServiceWorker(async () => {
      throw error;
    });

    runScript().fireLoad();

    await vi.waitFor(() =>
      expect(warn).toHaveBeenCalledWith('Service Worker の登録に失敗しました', error)
    );
  });

  it('Service Worker に対応していないブラウザでは load を待たず、何もしない', () => {
    const { fireLoad } = runScript();

    expect(loadHandlers).toHaveLength(0);
    expect(fireLoad).not.toThrow();
  });
});
