import { describe, expect, it } from 'vitest';
import { buildSkillUsage, splitTechnologies } from '@/src/libs/resume/technologies';

const skillSet = (category: string, skills: { name: string; hidden?: boolean }[]): SkillSet =>
  ({
    id: category,
    category,
    skills: skills.map(({ name, hidden = false }) => ({
      fieldId: 'skill',
      name,
      logo: undefined,
      hidden,
    })),
  }) as unknown as SkillSet;

const career = (info: Partial<CareerInfo>[]): Career =>
  ({ id: 'c', info: info.map((i) => ({ fieldId: 'infomation', ...i })) }) as Career;

describe('splitTechnologies', () => {
  it('改行・カンマ・読点で区切る', () => {
    expect(splitTechnologies('React\nNext.js, TypeScript、Sass')).toEqual([
      'React',
      'Next.js',
      'TypeScript',
      'Sass',
    ]);
  });

  it('空の要素は除き、未指定は空配列', () => {
    expect(splitTechnologies('  \n , ')).toEqual([]);
    expect(splitTechnologies(undefined)).toEqual([]);
  });
});

describe('buildSkillUsage', () => {
  it('大文字小文字・前後の空白を無視して使われたプロジェクトを集める', () => {
    const result = buildSkillUsage(
      [skillSet('Frontend', [{ name: 'React' }])],
      [
        career([
          { project: '案件A', technologies: ' react ' },
          { project: '案件B', technologies: 'React' },
        ]),
      ],
    );
    expect(result).toEqual([
      { category: 'Frontend', skills: [{ name: 'React', projects: ['案件A', '案件B'] }] },
    ]);
  });

  it('NextJS は Next.js と一致しない', () => {
    const result = buildSkillUsage(
      [skillSet('Frontend', [{ name: 'Next.js' }])],
      [career([{ project: '案件A', technologies: 'NextJS' }])],
    );
    expect(result[0].skills).toEqual([{ name: 'Next.js', projects: [] }]);
  });

  it('hidden のスキルと、全部 hidden のカテゴリは含めない', () => {
    const result = buildSkillUsage(
      [
        skillSet('Frontend', [{ name: 'React' }, { name: 'Vue', hidden: true }]),
        skillSet('Other', [{ name: 'Perl', hidden: true }]),
      ],
      [],
    );
    expect(result).toEqual([{ category: 'Frontend', skills: [{ name: 'React', projects: [] }] }]);
  });

  it('project が空のプロジェクトは projects に入れない', () => {
    const result = buildSkillUsage(
      [skillSet('Frontend', [{ name: 'React' }])],
      [
        career([
          { project: '', technologies: 'React' },
          { technologies: 'React' },
          { project: '案件A', technologies: 'React' },
        ]),
      ],
    );
    expect(result[0].skills[0].projects).toEqual(['案件A']);
  });

  it('複数の職務経歴で同じプロジェクト名は 1 回だけ、初出の順に入れる', () => {
    const result = buildSkillUsage(
      [skillSet('Frontend', [{ name: 'React' }])],
      [
        career([{ project: '案件A', technologies: 'React' }]),
        career([
          { project: '案件B', technologies: 'React' },
          { project: '案件A', technologies: 'React' },
        ]),
      ],
    );
    expect(result[0].skills[0].projects).toEqual(['案件A', '案件B']);
  });
});
