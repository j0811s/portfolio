import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { LoadingBoard } from '@/src/components';

it('読み込み中であることを支援技術に伝える', () => {
  render(<LoadingBoard />);

  expect(screen.getByRole('status', { name: '読み込み中' })).toBeTruthy();
});
