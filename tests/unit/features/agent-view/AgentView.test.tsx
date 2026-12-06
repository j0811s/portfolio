import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import AgentView from '@/src/features/agent-view/components/AgentView';

const markdown = '# 職務経歴書\n\n- 項目 <b>x</b>';

describe('AgentView', () => {
  it('見出し・ボタン・リンクを表示する', () => {
    render(
      <AgentView title="職務経歴書" markdown={markdown} rawHref="/resume.md" humanHref="/resume" />,
    );
    expect(screen.getByText('[ agent view ]')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: '職務経歴書' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'copy markdown' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'raw .md' }).getAttribute('href')).toBe('/resume.md');
    expect(screen.getByRole('link', { name: 'view as human' }).getAttribute('href')).toBe(
      '/resume',
    );
  });

  it('markdown を pre の中にそのまま（エスケープして）表示する', () => {
    const { container } = render(
      <AgentView title="職務経歴書" markdown={markdown} rawHref="/a.md" humanHref="/a" />,
    );
    const pre = container.querySelector('pre');
    expect(pre?.textContent).toBe(markdown);
    expect(pre?.querySelector('b')).toBeNull();
  });
});
