import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import CopyMarkdownButton from '@/src/features/agent-view/components/CopyMarkdownButton';

const setClipboard = (value: unknown) => {
  Object.defineProperty(navigator, 'clipboard', { value, configurable: true });
};

describe('CopyMarkdownButton', () => {
  afterEach(() => {
    setClipboard(undefined);
  });

  it('クリック前は状態表示が空で aria-live="polite" を持つ', () => {
    render(<CopyMarkdownButton markdown="# a" />);
    const status = screen.getByRole('status');
    expect(status.textContent).toBe('');
    expect(status.getAttribute('aria-live')).toBe('polite');
  });

  it('クリックで markdown をコピーし「コピーしました」と表示する', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard({ writeText });
    render(<CopyMarkdownButton markdown="# 見出し" />);
    fireEvent.click(screen.getByRole('button', { name: 'copy markdown' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('コピーしました'));
    expect(writeText).toHaveBeenCalledWith('# 見出し');
  });

  it('writeText が reject したら「コピーできませんでした」と表示する', async () => {
    setClipboard({ writeText: vi.fn().mockRejectedValue(new Error('denied')) });
    render(<CopyMarkdownButton markdown="x" />);
    fireEvent.click(screen.getByRole('button', { name: 'copy markdown' }));
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toBe('コピーできませんでした')
    );
  });

  it('navigator.clipboard が undefined でも例外を投げず「コピーできませんでした」と表示する', async () => {
    setClipboard(undefined);
    render(<CopyMarkdownButton markdown="x" />);
    fireEvent.click(screen.getByRole('button', { name: 'copy markdown' }));
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toBe('コピーできませんでした')
    );
  });
});
