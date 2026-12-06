import type { Metadata } from 'next';
import { AgentView } from '@/src/features/agent-view';
import { resumeToMarkdown } from '@/src/libs/markdown/resumeToMarkdown';
import { fetchCareerAll, fetchResume } from '@/src/libs/microcms/resume';
import { fetchSkillAll } from '@/src/libs/microcms/skill';
import { metadata as rootMetadata } from '@/src/app/layout';

export const revalidate = 3600;

export const metadata: Metadata = {
  ...rootMetadata,
  title: '職務経歴書（agent view）',
  description: '職務経歴書を Markdown で表示するページです。',
  robots: { index: false, follow: false },
  alternates: { canonical: '/resume/' },
};

export default async function ResumeAgentPage() {
  const [resume, careers, skillSets] = await Promise.all([
    fetchResume(),
    fetchCareerAll(),
    fetchSkillAll(),
  ]);

  return (
    <AgentView
      title="職務経歴書"
      markdown={resumeToMarkdown(resume, careers, skillSets)}
      rawHref="/resume/index.md"
      humanHref="/resume/"
    />
  );
}
