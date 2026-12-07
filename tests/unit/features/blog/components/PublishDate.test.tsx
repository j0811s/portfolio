import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import PublishDate from '@/src/features/blog/components/PublishDate';

const times = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('time')).map((time) => time.textContent);

describe('PublishDate', () => {
  it('公開日と更新日が日本時間で同じ日なら、更新日を出さない（UTC では別の日でも。#113）', () => {
    const { container } = render(
      <PublishDate publishedAt="2025-12-31T15:30:00.000Z" updatedAt="2026-01-01T03:00:00.000Z" />
    );
    expect(times(container)).toEqual(['2026/01/01']);
    expect(screen.queryByLabelText('更新日')).toBeNull();
  });

  it('公開日と更新日が日本時間で別の日なら、更新日も出す（UTC では同じ日でも。#113）', () => {
    const { container } = render(
      <PublishDate publishedAt="2026-01-01T14:00:00.000Z" updatedAt="2026-01-01T16:00:00.000Z" />
    );
    expect(times(container)).toEqual(['2026/01/01', '2026/01/02']);
    expect(screen.getByLabelText('更新日')).toBeTruthy();
  });

  it('公開日か更新日が無ければ何も表示しない', () => {
    const { container } = render(<PublishDate publishedAt="2026-01-01T00:00:00.000Z" />);
    expect(container.innerHTML).toBe('');
  });

  it('解釈できない日時があれば何も表示しない', () => {
    const { container } = render(
      <PublishDate publishedAt="invalid" updatedAt="2026-01-01T00:00:00.000Z" />
    );
    expect(container.innerHTML).toBe('');
  });
});
