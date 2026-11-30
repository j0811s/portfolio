import { render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it } from 'vitest';
import SectionTitle from '@/src/components/ui/SectionTitle';

describe('SectionTitle', () => {
  it.each(['default', 'editorial'] as const)(
    '%s の見出しに ref と tabIndex を渡し、プログラムからフォーカスできる',
    (variant) => {
      const ref = createRef<HTMLHeadingElement>();
      render(<SectionTitle title="投稿" variant={variant} level={2} ref={ref} tabIndex={-1} />);

      const heading = screen.getByRole('heading', { level: 2, name: '投稿' });
      expect(ref.current).toBe(heading);
      expect(heading.getAttribute('tabindex')).toBe('-1');

      ref.current?.focus();
      expect(document.activeElement).toBe(heading);
    }
  );

  it('tabIndex を渡さなければ、見出しはフォーカスできる要素にならない', () => {
    render(<SectionTitle title="投稿" />);
    expect(screen.getByRole('heading', { level: 1 }).hasAttribute('tabindex')).toBe(false);
  });
});
