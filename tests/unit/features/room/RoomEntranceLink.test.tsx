import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const push = vi.fn();
const ENTRANCE = '@/src/features/room/components/playRoomEntrance';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

vi.mock('next/link', () => ({
  default: ({
    children,
    href,
    onNavigate,
  }: {
    children: React.ReactNode;
    href: string;
    onNavigate: (event: { preventDefault: () => void }) => void;
  }) => (
    <a
      href={href}
      onClick={(event) => {
        event.preventDefault();
        onNavigate({ preventDefault: () => {} });
      }}
    >
      {children}
    </a>
  ),
}));

/** 動きのコードを差し替えて、マスコットのいるページでリンクを押す */
const pressLink = async (entrance: () => unknown) => {
  vi.doMock(ENTRANCE, entrance as () => Record<string, unknown>);
  const { RoomEntranceLink } = await import('@/src/features/room/components/RoomEntranceLink');
  render(
    <>
      <div data-mascot data-state="ready" />
      <RoomEntranceLink>ナビの部屋</RoomEntranceLink>
    </>
  );
  fireEvent.click(screen.getByRole('link', { name: 'ナビの部屋' }));
};

beforeEach(() => {
  vi.resetModules();
  push.mockReset();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  vi.doUnmock(ENTRANCE);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('RoomEntranceLink', () => {
  it('動きを始められたら、移るのは動きに任せる', async () => {
    const playRoomEntrance = vi.fn(() => true);
    await pressLink(() => ({ playRoomEntrance }));
    await vi.waitFor(() => expect(playRoomEntrance).toHaveBeenCalledOnce());
    expect(push).not.toHaveBeenCalled();
  });

  it.each([
    ['動きを始められない', () => ({ playRoomEntrance: () => false })],
    [
      '動きの途中で例外が出た',
      () => ({
        playRoomEntrance: () => {
          throw new Error('描けない');
        },
      }),
    ],
    [
      '動きのコードを読み込めない',
      () => {
        throw new Error('読み込めない');
      },
    ],
  ])('%sときは、すぐに部屋へ移る', async (_, entrance) => {
    await pressLink(entrance);
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith('/room/'));
    expect(push).toHaveBeenCalledOnce();
  });

  it('動きのコードが 1 秒以内に届かなければ、動きを見せずに移る', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    await pressLink(() => new Promise(() => {}));
    await vi.advanceTimersByTimeAsync(900);
    expect(push).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(push).toHaveBeenCalledOnce();
  });

  it('待っているあいだにほかのページへ移ったら、部屋へは移らない', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    await pressLink(() => new Promise(() => {}));
    window.history.replaceState(null, '', '/blog/');
    await vi.advanceTimersByTimeAsync(1100);
    expect(push).not.toHaveBeenCalled();
  });
});
