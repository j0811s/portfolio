import { buildSkillUsage, splitTechnologies } from '@/src/libs/resume/technologies';

/** 前後の空白を除く（内部の改行は保つ）。未指定は空文字 */
const clean = (value: string | undefined): string => value?.trim() ?? '';

/** 見出し（`**ラベル**`）と本文のブロック。本文が空なら出さない */
const labeled = (label: string, body: string): string[] => (body ? [`**${label}**`, body] : []);

/** `## 見出し` と中身のブロック。中身が無ければ出さない */
const section = (title: string, blocks: string[]): string[] =>
  blocks.length > 0 ? [`## ${title}`, ...blocks] : [];

/** 職務経歴の 1 プロジェクト分のブロック */
const projectBlocks = (info: CareerInfo): string[] => {
  const project = clean(info.project);
  const url = clean(info.url);
  const role = clean(info.role);
  const list = [url && `- URL: ${url}`, role && `- 役割: ${role}`].filter(Boolean).join('\n');
  const technologies = splitTechnologies(info.technologies)
    .map((technology) => `- ${technology}`)
    .join('\n');

  return [
    ...(project ? [`#### ${project}`] : []),
    ...(list ? [list] : []),
    ...labeled('詳細', clean(info.details)),
    ...labeled('メンバー', clean(info.member)),
    ...labeled('技術スタック', technologies),
    ...labeled('成果', clean(info.achievements)),
  ];
};

/** 職務経歴 1 社分のブロック。会社名・期間が空なら見出しを出さない */
const careerBlocks = (career: Career): string[] => {
  const company = clean(career.company);
  const period = clean(career.period);
  const heading = company && period ? `${company}（${period}）` : company || period;
  const projects = (career.info ?? []).flatMap(projectBlocks);
  if (projects.length === 0) return [];
  return [...(heading ? [`### ${heading}`] : []), ...projects];
};

/**
 * 職務経歴書を Markdown にする（agent view 用）。
 * 空の項目は見出しごと出さない。テキストエリアの改行は保ち、出力の末尾は改行 1 つ。
 * 技術スキルは、職務経歴の技術スタックと突き合わせて使ったプロジェクト名を添える。
 */
export const resumeToMarkdown = (
  resume: Resume,
  careers: Career[],
  skillSets: SkillSet[]
): string => {
  const skillBlocks = buildSkillUsage(skillSets, careers).flatMap(({ category, skills }) => [
    `### ${category}`,
    skills
      .map(({ name, projects }) =>
        projects.length > 0 ? `- ${name}（${projects.join('、')}）` : `- ${name}`
      )
      .join('\n'),
  ]);

  const blocks = [
    '# 職務経歴書',
    ...section('職務要約', [clean(resume.summary)].filter(Boolean)),
    ...section('活かせる経験・スキル', [clean(resume.strengths)].filter(Boolean)),
    ...section('職務経歴', careers.flatMap(careerBlocks)),
    ...section('技術スキル', skillBlocks),
    ...section('自己PR', [clean(resume.selfPr)].filter(Boolean)),
  ];

  return `${blocks.join('\n\n')}\n`;
};
