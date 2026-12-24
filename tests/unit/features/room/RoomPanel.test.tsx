import { fireEvent, render, screen, within } from '@testing-library/react';
import { type ComponentProps, createElement, createRef, type MouseEvent } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { ChatAnchor } from '@/src/features/mascot';
import { RoomPanel } from '@/src/features/room/components/RoomPanel';
import type { RoomPanelKind, RoomPost, RoomSkillGroup } from '@/src/features/room/types';

const navigation = vi.hoisted(() => ({ go: () => {} }));
vi.mock('next/link', () => ({
  default: ({
    onNavigate,
    ...props
  }: ComponentProps<'a'> & { onNavigate?: (event: { preventDefault: () => void }) => void }) =>
    createElement('a', {
      ...props,
      onClick: (event: MouseEvent) => {
        event.preventDefault();
        const preventDefault = vi.fn();
        onNavigate?.({ preventDefault });
        if (preventDefault.mock.calls.length === 0) navigation.go();
      },
    }),
}));

const anchor: ChatAnchor = { x: 200, y: 100, size: 80, viewport: { w: 1280, h: 736 } };

const renderPanel = (
  kind: RoomPanelKind,
  data: {
    posts?: readonly RoomPost[];
    pastPosts?: readonly RoomPost[];
    skillGroups?: readonly RoomSkillGroup[];
    takeOverPostNavigation?: (post: RoomPost) => boolean;
  } = {}
) => {
  const onClose = vi.fn();
  render(
    <RoomPanel
      kind={kind}
      anchor={anchor}
      posts={data.posts ?? []}
      pastPosts={data.pastPosts ?? []}
      skillGroups={data.skillGroups ?? []}
      panelRef={createRef()}
      takeOverPostNavigation={data.takeOverPostNavigation ?? (() => false)}
      onClose={onClose}
    />
  );
  return { onClose };
};

describe('RoomPanel', () => {
  it('パソコン: 投稿へのリンクを並べる', () => {
    renderPanel('pc', { posts: [{ id: 'a1', title: '最初の記事' }] });
    const dialog = screen.getByRole('dialog', { name: 'パソコン：最新の投稿' });
    const link = within(dialog).getByRole('link', { name: '最初の記事' });
    // テストでは next.config.js の trailingSlash が効かず、末尾の / を落とした href になる
    expect(link.getAttribute('href')).toMatch(/^\/blog\/a1\/?$/);
  });

  it.each<[RoomPanelKind, boolean, string]>([
    ['pc', true, '動きに任せて、リンクでは移らない'],
    ['pc', false, 'リンクで移る'],
    ['dream', true, '動きに任せて、リンクでは移らない'],
    ['dream', false, 'リンクで移る'],
  ])('%s: 投稿を選ぶと知らせる。%s が返れば、%s', (kind, handled) => {
    const post = { id: 'a1', title: '最初の記事' };
    const takeOverPostNavigation = vi.fn(() => handled);
    renderPanel(kind, { posts: [post], pastPosts: [post], takeOverPostNavigation });
    const go = vi.spyOn(navigation, 'go');
    fireEvent.click(screen.getByRole('link', { name: post.title }));
    expect(takeOverPostNavigation).toHaveBeenCalledExactlyOnceWith(post);
    expect(go).toHaveBeenCalledTimes(handled ? 0 : 1);
  });

  it('パソコン: 投稿が無ければ、無いと知らせる（空のリストを出さない）', () => {
    renderPanel('pc');
    const dialog = screen.getByRole('dialog', { name: 'パソコン：最新の投稿' });
    expect(within(dialog).queryByText('まだ投稿がありません。')).not.toBeNull();
    expect(within(dialog).queryByRole('list')).toBeNull();
  });

  it('本棚: カテゴリーごとにスキルの名前を並べる', () => {
    renderPanel('skills', { skillGroups: [{ category: 'フロントエンド', names: ['React'] }] });
    const dialog = screen.getByRole('dialog', { name: '本棚：スキル' });
    expect(within(dialog).queryByText('フロントエンド')).not.toBeNull();
    expect(within(dialog).getByRole('listitem').textContent).toBe('React');
  });

  it('本棚: スキルが無ければ、無いと知らせる', () => {
    renderPanel('skills');
    const dialog = screen.getByRole('dialog', { name: '本棚：スキル' });
    expect(within(dialog).queryByText('スキルはまだ並んでいません。')).not.toBeNull();
    expect(within(dialog).queryByRole('listitem')).toBeNull();
  });

  it('夢: 過去の投稿を 1 件出し、「別の夢を見る」で別の投稿に替える', () => {
    renderPanel('dream', {
      pastPosts: [
        { id: 'p1', title: '昔の記事' },
        { id: 'p2', title: 'もっと昔の記事' },
      ],
    });
    const dialog = within(screen.getByRole('dialog', { name: '夢：過去の投稿' }));
    const before = dialog.getByRole('link').textContent;
    fireEvent.click(dialog.getByRole('button', { name: '別の夢を見る' }));
    const after = dialog.getByRole('link').textContent;
    expect([before, after].sort()).toEqual(['もっと昔の記事', '昔の記事']);
  });

  it('夢: 過去の投稿が 1 件なら、「別の夢を見る」を出さない', () => {
    renderPanel('dream', { pastPosts: [{ id: 'p1', title: '昔の記事' }] });
    expect(screen.getByRole('link', { name: '昔の記事' })).not.toBeNull();
    expect(screen.queryByRole('button', { name: '別の夢を見る' })).toBeNull();
  });

  it('Escape と閉じるボタンで閉じる', () => {
    const { onClose } = renderPanel('pc');
    const dialog = screen.getByRole('dialog');
    fireEvent.keyDown(dialog, { key: 'Escape' });
    fireEvent.click(within(dialog).getByRole('button', { name: '閉じる' }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
