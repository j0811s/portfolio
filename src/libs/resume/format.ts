import { splitTechnologies } from '@/src/libs/resume/technologies';

/** 前後の空白を除く（内部の改行は保つ）。未指定は空文字 */
export const clean = (value: string | undefined): string => value?.trim() ?? '';

/** 職務経歴の見出し。会社名・期間の片方だけならその一方、両方なければ空文字 */
export const careerHeading = (career: Career): string => {
  const company = clean(career.company);
  const period = clean(career.period);
  return company && period ? `${company}（${period}）` : company || period;
};

/** 1 プロジェクトに出す項目が 1 つでもあるか（Markdown と人間向けページで同じ判定にする） */
export const hasProjectContent = (info: CareerInfo): boolean =>
  [info.project, info.url, info.role, info.details, info.member, info.achievements].some(
    (value) => clean(value) !== ''
  ) || splitTechnologies(info.technologies).length > 0;
