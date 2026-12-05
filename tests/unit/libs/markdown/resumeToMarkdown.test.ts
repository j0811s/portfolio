import { describe, expect, it } from 'vitest';
import { resumeToMarkdown } from '@/src/libs/markdown/resumeToMarkdown';

const emptyResume = {} as Resume;

const info = (value: Partial<CareerInfo>): CareerInfo => ({ fieldId: 'infomation', ...value });
const career = (value: Partial<Career>): Career => ({ id: 'c1', ...value }) as Career;
const skillSet = (category: string, names: string[]): SkillSet =>
  ({
    id: category,
    category,
    skills: names.map((name) => ({ fieldId: 'skill', name, hidden: false })),
  }) as unknown as SkillSet;

describe('resumeToMarkdown', () => {
  it('全項目が入ったデータで期待する形と完全一致する', () => {
    const resume = { summary: '要約です', strengths: '強みです', selfPr: '自己PRです' } as Resume;
    const careers = [
      career({
        company: '株式会社サンプル',
        period: '2016 ~ 2018',
        info: [
          info({
            project: '案件A',
            url: 'https://example.com',
            role: 'リーダー',
            details: '詳細です',
            member: '5名',
            technologies: 'React\nSass',
            achievements: '成果です',
          }),
        ],
      }),
    ];
    const skillSets = [skillSet('Frontend', ['React', 'Vue'])];

    expect(resumeToMarkdown(resume, careers, skillSets)).toBe(`# 職務経歴書

## 職務要約

要約です

## 活かせる経験・スキル

強みです

## 職務経歴

### 株式会社サンプル（2016 ~ 2018）

#### 案件A

- URL: https://example.com
- 役割: リーダー

**詳細**

詳細です

**メンバー**

5名

**技術スタック**

- React
- Sass

**成果**

成果です

## 技術スキル

### Frontend

- React（案件A）
- Vue

## 自己PR

自己PRです
`);
  });

  it('テキストエリアの改行を保つ', () => {
    const md = resumeToMarkdown({ summary: '1行目\n2行目' } as Resume, [], []);
    expect(md).toContain('1行目\n2行目');
  });

  it('空の項目は見出しごと出さない', () => {
    expect(resumeToMarkdown(emptyResume, [], [])).toBe('# 職務経歴書\n');
    expect(
      resumeToMarkdown(
        { summary: '  ' } as Resume,
        [career({ company: ' ', info: [info({})] })],
        []
      )
    ).toBe('# 職務経歴書\n');
  });

  it('company と period の片方・両方が空のときの見出し', () => {
    const base = [info({ project: '案件A' })];
    expect(
      resumeToMarkdown(emptyResume, [career({ period: '2016 ~ 2018', info: base })], [])
    ).toContain('### 2016 ~ 2018\n');
    expect(
      resumeToMarkdown(emptyResume, [career({ company: '会社名', info: base })], [])
    ).toContain('### 会社名\n');
    const both = resumeToMarkdown(emptyResume, [career({ info: base })], []);
    expect(both).not.toContain('###  ');
    expect(both).toBe('# 職務経歴書\n\n## 職務経歴\n\n#### 案件A\n');
  });

  it('url が https:// で始まらなくてもそのまま出す', () => {
    const md = resumeToMarkdown(
      emptyResume,
      [career({ company: 'X', info: [info({ project: 'P', url: 'example.com' })] })],
      []
    );
    expect(md).toContain('- URL: example.com\n');
    expect(md).not.toContain('- 役割:');
  });

  it('project が空でも他の項目は見出しなしで出す', () => {
    const md = resumeToMarkdown(
      emptyResume,
      [career({ company: 'X', info: [info({ details: '詳細' })] })],
      []
    );
    expect(md).toBe('# 職務経歴書\n\n## 職務経歴\n\n### X\n\n**詳細**\n\n詳細\n');
  });

  it('技術スキルは使ったプロジェクトが複数なら読点で並べる', () => {
    const careers = [
      career({
        info: [
          info({ project: 'A', technologies: 'React' }),
          info({ project: 'B', technologies: 'react' }),
        ],
      }),
    ];
    const md = resumeToMarkdown(emptyResume, careers, [skillSet('FE', ['React'])]);
    expect(md).toContain('- React（A、B）\n');
  });
});
