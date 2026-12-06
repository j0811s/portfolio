import { markdownResponse } from '@/src/libs/markdown/markdownResponse';
import { resumeToMarkdown } from '@/src/libs/markdown/resumeToMarkdown';
import { fetchCareerAll, fetchResume } from '@/src/libs/microcms/resume';
import { fetchSkillAll } from '@/src/libs/microcms/skill';

export const revalidate = 3600;

/**
 * 職務経歴書の Markdown（agent view の raw 版）。
 * 取得に失敗したらそのまま投げる（ISR の再生成は失敗扱いになり、前回の内容が出続ける）。
 */
export async function GET() {
  const [resume, careers, skillSets] = await Promise.all([
    fetchResume(),
    fetchCareerAll(),
    fetchSkillAll(),
  ]);

  return markdownResponse(resumeToMarkdown(resume, careers, skillSets));
}
