import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import ViewSwitcher from '@/src/features/agent-view/components/ViewSwitcher';

describe('ViewSwitcher', () => {
  it('current=human: human は aria-current、agent はリンク', () => {
    render(<ViewSwitcher current="human" humanHref="/r" agentHref="/r?view=agent" />);
    expect(screen.getByText('view as:')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'human' })).toBeNull();
    expect(screen.getByText('human').getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'agent' }).getAttribute('href')).toBe('/r?view=agent');
  });

  it('current=agent: agent は aria-current、human はリンク', () => {
    render(<ViewSwitcher current="agent" humanHref="/r" agentHref="/r?view=agent" />);
    expect(screen.queryByRole('link', { name: 'agent' })).toBeNull();
    expect(screen.getByText('agent').getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'human' }).getAttribute('href')).toBe('/r');
  });
});
