import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ResumeDocument } from '@/src/features/resume';

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

const meta = {
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  publishedAt: '2026-01-01T00:00:00.000Z',
  revisedAt: '2026-01-01T00:00:00.000Z',
};

const resume: Resume = {
  ...meta,
  summary: 'サンプルの職務要約',
  strengths: 'サンプルの強み',
  selfPr: 'サンプルの自己PR',
};

const careers: Career[] = [
  {
    ...meta,
    id: 'c1',
    company: 'サンプル株式会社',
    period: '2020年4月〜2024年3月',
    info: [
      {
        fieldId: 'infomation',
        project: '案件A',
        details: 'サンプルの詳細',
        url: 'https://example.com/a',
        role: 'リード',
        member: '5名',
        technologies: 'React, TypeScript',
        achievements: 'サンプルの成果',
      },
    ],
  },
];

const skillSets: SkillSet[] = [
  {
    ...meta,
    id: 's1',
    category: 'フロントエンド',
    skills: [
      { name: 'React', logo: { url: 'https://example.com/r.png', width: 10, height: 10 } },
      { name: 'Vue', logo: { url: 'https://example.com/v.png', width: 10, height: 10 } },
    ],
  } as SkillSet,
];

const headingTexts = () =>
  screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);

describe('ResumeDocument', () => {
  it('全項目があると見出しが Markdown と同じ順番で出る', () => {
    render(<ResumeDocument resume={resume} careers={careers} skillSets={skillSets} />);

    expect(headingTexts()).toEqual([
      '職務要約',
      '活かせる経験・スキル',
      '職務経歴',
      '技術スキル',
      '自己PR',
    ]);
    expect(screen.getByText('サンプルの職務要約')).toBeTruthy();
    expect(screen.getByText('サンプル株式会社（2020年4月〜2024年3月）')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 4, name: '案件A' })).toBeTruthy();
    expect(screen.getAllByText('React').length).toBeGreaterThan(0);
    expect(screen.getByText('TypeScript')).toBeTruthy();
  });

  it('全部空なら見出しを出さず、例外も出ない', () => {
    render(<ResumeDocument resume={{ ...meta }} careers={[]} skillSets={[]} />);

    expect(screen.queryAllByRole('heading', { level: 2 })).toEqual([]);
  });

  it('https の url は別タブのリンクになり、それ以外はテキストになる', () => {
    const withText: Career[] = [
      {
        ...careers[0],
        id: 'c2',
        info: [{ fieldId: 'infomation', project: '案件B', url: 'example.com' }],
      },
    ];
    render(
      <ResumeDocument resume={{ ...meta }} careers={[...careers, ...withText]} skillSets={[]} />
    );

    const link = screen.getByRole('link', { name: 'https://example.com/a' });
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noreferrer');
    expect(screen.queryByRole('link', { name: 'example.com' })).toBeNull();
    expect(screen.getByText('example.com')).toBeTruthy();
  });

  it('技術スキルに、スキルとそれを使った案件が出る。使っていないスキルは名前だけ', () => {
    render(<ResumeDocument resume={{ ...meta }} careers={careers} skillSets={skillSets} />);

    const skills = screen.getByRole('region', { name: '技術スキル' });
    expect(skills.textContent).toContain('React');
    expect(skills.textContent).toContain('案件A');
    expect(skills.textContent).toContain('Vue');
  });

  it('技術スキルはカテゴリごとのチップの一覧で、使った案件の件数と案件名を添える', () => {
    render(<ResumeDocument resume={{ ...meta }} careers={careers} skillSets={skillSets} />);

    const skills = screen.getByRole('region', { name: '技術スキル' });
    const items = within(skills).getAllByRole('listitem');
    const react = items.find((item) => item.textContent?.includes('React'));
    const vue = items.find((item) => item.textContent?.includes('Vue'));

    // 件数は見た目だけ（読み上げは案件名に任せる）
    const count = react?.querySelector('[aria-hidden="true"]');
    expect(count?.textContent).toBe('×1');
    expect(react?.textContent).toBe('React×1');
    // 案件名はチップの並びの下に、スキル名と組にして出す
    const term = within(skills).getByRole('term');
    expect(term.textContent).toBe('React');
    expect(term.nextElementSibling?.textContent).toBe('案件A');
    // 使っていないスキルは名前だけ（件数も括弧も出さない）
    expect(vue?.textContent).toBe('Vue');
  });

  it('案件名が無くても他の項目は出し、中身が無い案件と会社は出さない', () => {
    const partial: Career[] = [
      {
        ...meta,
        id: 'c3',
        company: '空の会社',
        info: [{ fieldId: 'infomation', project: ' ', technologies: ', ' }],
      },
      {
        ...meta,
        id: 'c4',
        company: '名無し案件の会社',
        info: [{ fieldId: 'infomation', achievements: '成果だけ' }],
      },
    ];
    render(<ResumeDocument resume={{ ...meta }} careers={partial} skillSets={[]} />);

    expect(screen.queryByText('空の会社')).toBeNull();
    expect(screen.getByText('名無し案件の会社')).toBeTruthy();
    expect(screen.getByText('成果だけ')).toBeTruthy();
  });
});
