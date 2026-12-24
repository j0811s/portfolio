import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import GlobalFooter from '@/src/features/footer/components/GlobalFooter';

vi.mock('next/dynamic', () => ({ default: () => () => null }));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

describe('GlobalFooter', () => {
  it('nav を「フッターナビゲーション」という名前で区別でき、その中にサイト内のリンクがある', () => {
    render(<GlobalFooter />);

    const nav = screen.getByRole('navigation', { name: 'フッターナビゲーション' });
    const links = Array.from(nav.querySelectorAll('a'), (a) => a.getAttribute('href'));
    expect(links).toEqual(['/', '/blog/', '/room/']);
  });
});
