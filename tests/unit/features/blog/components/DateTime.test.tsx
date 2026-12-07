import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import DateTime from '@/src/features/blog/components/DateTime';

describe('DateTime', () => {
  it('date が空文字の場合は何も表示しない', () => {
    const { container } = render(<DateTime date="" />);
    expect(container.querySelector('time')).toBeNull();
  });

  it('解釈できない日時は何も表示しない（例外でページ全体をエラーにしない）', () => {
    const { container } = render(<DateTime date="invalid" />);
    expect(container.querySelector('time')).toBeNull();
  });

  it('YYYY/MM/DD で日付を表示する', () => {
    render(<DateTime date="2024-01-15" />);
    const time = screen.getByText('2024/01/15');
    expect(time.tagName).toBe('TIME');
    expect(time.getAttribute('dateTime')).toBe('2024-01-15');
  });

  it('dateTime 属性に元の日付文字列が設定される', () => {
    render(<DateTime date="2024-12-31T10:00:00.000Z" />);
    const time = screen.getByText('2024/12/31');
    expect(time.getAttribute('dateTime')).toBe('2024-12-31T10:00:00.000Z');
  });

  it('日本時間の 0:00〜8:59 の日時を、UTC の前日ではなく日本時間の日付で表示する（#113）', () => {
    render(<DateTime date="2025-12-31T15:30:00.000Z" />);
    expect(screen.getByText('2026/01/01')).toBeTruthy();
  });
});
