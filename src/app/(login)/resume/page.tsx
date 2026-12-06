import styles from '@/src/styles/pages/resume.module.css';
import type { Metadata } from 'next';
import { Breadcrumb, SectionTitle } from '@/src/components';
import { SITE_URL } from '@/src/constants/site';
import { ViewSwitcher } from '@/src/features/agent-view';
import { ResumeDocument } from '@/src/features/resume';
import { fetchCareerAll, fetchResume } from '@/src/libs/microcms/resume';
import { fetchSkillAll } from '@/src/libs/microcms/skill';
import { metadata as rootMetadata } from '@/src/app/layout';

export const revalidate = 3600;

export const metadata: Metadata = {
  ...rootMetadata,
  title: '職務経歴書',
  description: '職務経歴書のページです。',
};

export default async function ResumePage() {
  const [resume, careers, skillSets] = await Promise.all([
    fetchResume(),
    fetchCareerAll(),
    fetchSkillAll(),
  ]);

  const breadcrumb = [
    { name: 'トップページ', url: SITE_URL },
    { name: '職務経歴書', url: '/resume/' },
  ];

  return (
    <div className={styles.container}>
      <Breadcrumb data={breadcrumb} />
      <ViewSwitcher current="human" humanHref="/resume/" agentHref="/resume/agent/" />
      <SectionTitle title="職務経歴書" level={1} />
      <ResumeDocument resume={resume} careers={careers} skillSets={skillSets} />
    </div>
  );
}
