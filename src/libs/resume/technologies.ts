/** 技術スタックの区切り（改行・半角カンマ・読点） */
const TECHNOLOGY_SEPARATOR = /[\n,、]/;

/** 突き合わせ用に前後の空白を除いて小文字にする */
const normalize = (value: string): string => value.trim().toLowerCase();

/**
 * 職務経歴の技術スタック（テキストエリアの文字列）を、改行・`,`・`、` で区切った配列にする。
 * 前後の空白を除き、空の要素は捨てる。
 */
export const splitTechnologies = (value: string | undefined): string[] =>
  (value ?? '')
    .split(TECHNOLOGY_SEPARATOR)
    .map((item) => item.trim())
    .filter((item) => item !== '');

/** カテゴリごとのスキルと、そのスキルを使ったプロジェクト名 */
export type SkillUsage = { category: string; skills: { name: string; projects: string[] }[] }[];

/**
 * スキル一覧と職務経歴の技術スタックを突き合わせ、スキルごとに使ったプロジェクト名を集める。
 * 一致は大文字小文字と前後の空白を無視した完全一致（`NextJS` と `Next.js` は別）。
 * `hidden` のスキルと、表示するスキルが無いカテゴリは含めない。プロジェクト名が空のものは入れない。
 */
export const buildSkillUsage = (skillSets: SkillSet[], careers: Career[]): SkillUsage => {
  const projectsByTechnology = new Map<string, string[]>();
  for (const career of careers) {
    for (const info of career.info ?? []) {
      const project = info.project?.trim();
      if (!project) continue;
      for (const technology of new Set(splitTechnologies(info.technologies).map(normalize))) {
        const projects = projectsByTechnology.get(technology) ?? [];
        if (!projects.includes(project)) projects.push(project);
        projectsByTechnology.set(technology, projects);
      }
    }
  }

  return skillSets
    .map(({ category, skills }) => ({
      category,
      skills: skills
        .filter((skill) => !skill.hidden)
        .map((skill) => ({
          name: skill.name,
          projects: projectsByTechnology.get(normalize(skill.name)) ?? [],
        })),
    }))
    .filter(({ skills }) => skills.length > 0);
};
