import { describe, expect, it } from 'vitest';
import { groupSkills } from '@/src/features/room';

const skill = (name: string, hidden = false) => ({ name, hidden });

describe('groupSkills', () => {
  it('カテゴリーごとに、スキルの名前を microCMS の並びのまま返す', () => {
    expect(
      groupSkills([
        { category: 'フロントエンド', skills: [skill('React'), skill('Next.js')] },
        { category: 'インフラ', skills: [skill('AWS')] },
      ])
    ).toEqual([
      { category: 'フロントエンド', names: ['React', 'Next.js'] },
      { category: 'インフラ', names: ['AWS'] },
    ]);
  });

  it('隠したスキルは出さない', () => {
    expect(
      groupSkills([{ category: 'フロントエンド', skills: [skill('React'), skill('jQuery', true)] }])
    ).toEqual([{ category: 'フロントエンド', names: ['React'] }]);
  });

  it('スキルが残らないカテゴリー（空・すべて隠した）は出さない', () => {
    expect(
      groupSkills([
        { category: '空', skills: [] },
        { category: 'すべて隠した', skills: [skill('A', true), skill('B', true)] },
        { category: 'ツール', skills: [skill('Git')] },
      ])
    ).toEqual([{ category: 'ツール', names: ['Git'] }]);
  });

  it('カテゴリーが無ければ空', () => {
    expect(groupSkills([])).toEqual([]);
  });
});
